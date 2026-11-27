import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { supportAccessEnabled, supportReason, supportGrantActive, supportRequestPending,
  buildSmmSupportSummary, SMM_SUPPORT_APPROVAL_MS, SMM_SUPPORT_REQUEST_MS } from "../src/lib/smm/support-access.ts"
const src = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")
test("X08 opt-in off and time limits are short", () => {
  assert.equal(supportAccessEnabled(undefined), false)
  assert.equal(supportAccessEnabled("false"), false)
  assert.equal(supportAccessEnabled("true"), true)
  assert.equal(SMM_SUPPORT_APPROVAL_MS, 15 * 60 * 1000)
  assert.equal(SMM_SUPPORT_REQUEST_MS, 24 * 60 * 60 * 1000)
  assert.match(src(".env.example"), /SMM_SUPPORT_ACCESS_ENABLED=false/)
})
test("X08 support request reasons are bounded", () => {
  assert.equal(supportReason("   Cần hỗ trợ    kiểm tra đơn "), "Cần hỗ trợ kiểm tra đơn")
  for (const bad of ["x", "<script>alert(1)</script>", "a".repeat(301), "line\nbreak"])
    assert.throws(() => supportReason(bad))
})
test("X08 no access until APPROVED for the same admin and before expiry", () => {
  const now = new Date("2026-11-22T00:00:00Z")
  const grant = { status: "APPROVED", adminId: "admin-A", userId: "customer-B", requestExpiresAt: new Date("2026-11-22T00:01:00Z"), approvedUntil: new Date("2026-11-22T00:10:00Z") }
  assert.equal(supportGrantActive(grant, "admin-A", now), true)
  assert.equal(supportGrantActive(grant, "admin-Z", now), false)
  assert.equal(supportGrantActive(grant, "admin-A", new Date("2026-11-22T00:10:00Z")), false)
  assert.equal(supportGrantActive({ ...grant, status: "PENDING" }, "admin-A", now), false)
  assert.equal(supportGrantActive({ ...grant, userId: "admin-A" }, "admin-A", now), false)
  assert.equal(supportRequestPending({ status: "PENDING", requestExpiresAt: grant.requestExpiresAt }, now), true)
  assert.equal(supportRequestPending({ status: "REVOKED", requestExpiresAt: grant.requestExpiresAt }, now), false)
})
test("X08 snapshot explicitly excludes wallet, session, password, email and target links", () => {
  const summary = buildSmmSupportSummary({ username: "test", count: 8,
    orders: [{ id: "id1", status: "PROCESSING", createdAt: new Date("2026-11-22Z"), money: 555, targetLink: "secret", email: "secret" }] })
  assert.deepEqual(Object.keys(summary).sort(), ["recentSmmOrders", "totalSmmOrders", "username"])
  assert.deepEqual(Object.keys(summary.recentSmmOrders[0]).sort(), ["createdAt", "id", "status"])
  assert.doesNotMatch(JSON.stringify(summary), /secret|555/)
})
test("X08 server scopes admin requests and grants by authenticated identities", () => {
  const service = src("src/services/smm/support-access.service.ts")
  assert.match(service, /assertSmmAdminPermission\(adminId, "support.view"\)/)
  assert.match(service, /adminId: oid\(adminId\)/)
  assert.match(service, /userId: oid\(userId\)/)
  assert.match(service, /status: "APPROVED", approvedUntil: \{ \$gt: now \}/)
  assert.match(service, /SmmSupportViewAudit\.create/)
  assert.match(service, /\.select\("username banned"\)/)
  assert.match(service, /\.select\("status createdAt"\)/)
  assert.doesNotMatch(service, /setCookie|cookies\(\)|jwt\.sign|impersonate|password:|user\.money/)
  const userRouter = src("src/trpc/routers/smm.router.ts")
  assert.match(userRouter, /decideSupportGrant: protectedProcedure/)
  const adminRouter = src("src/trpc/routers/admin-smm.router.ts")
  assert.match(adminRouter, /viewSupport: adminProcedure/)
  assert.match(adminRouter, /"support.view"/)
})
test("X08 audit and unique pending request indexes present", () => {
  const grant = src("src/models/smm-support-grant.model.ts")
  const audit = src("src/models/smm-support-view-audit.model.ts")
  assert.match(grant, /unique: true, partialFilterExpression: \{ status: "PENDING" \}/)
  assert.match(grant, /auditEvents:/)
  assert.match(grant, /expireAfterSeconds: 0/)
  assert.match(audit, /expireAfterSeconds: 0/)
})

test("X08 customers can audit every successful support view", () => {
  const svc = src("src/services/smm/support-access.service.ts")
  const page = src("src/app/smm/support/page.tsx")
  assert.match(svc, /SmmSupportViewAudit.find\(\{ userId: oid\(userId\) \}\)/)
  assert.match(page, /Nhật ký quản trị viên đã xem/)
})
test("P21 staging preflight is read-only, checks tenant uniqueness and support audit TTL", () => {
  const script = src("scripts/smm-p21-tenant-support-preflight.ts")
  assert.match(script, /STAGING_READ_ONLY/)
  assert.match(script, /SMM_CHECKOUT_ENABLED/)
  assert.match(script, /partialFilterExpression/)
  assert.match(script, /smm_support_view_audit/)
  assert.doesNotMatch(script, /createIndex\(|syncIndexes\(|deleteMany\(|updateOne\(/)
})

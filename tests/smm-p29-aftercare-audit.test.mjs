import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { auditSmmQaAftercare } from "../src/lib/smm/aftercare-audit.ts"

const id = "507f1f77bcf86cd799439011"
const userId = "507f1f77bcf86cd799439012"
const providerId = "507f1f77bcf86cd799439013"
const token = "ea0645cb-3b87-455c-a1a0-8b6d114de687"
const date = new Date("2026-11-22T07:00:00Z")
const fixture = () => ({
  attempt: { orderId: id, userId, providerId, kind: "CANCEL", attemptToken: token,
    phase: "ACCEPTED", supplierRequestSent: false, reference: null, resultRecordedAt: date },
  order: { id, userId, providerId, qaSandbox: true, status: "PROCESSING", upstreamOrderId: null,
    reservedVnd: 1000, chargedVnd: 1000, refundedVnd: 0 },
  dispatch: { orderId: id, userId, providerId, phase: "ACCEPTED", supplierRequestSent: false },
  operations: [{ orderId: id, userId, businessKey: `smm:${id}:CAPTURE`,
    kind: "CAPTURE", status: "APPLIED", amountVnd: 1000 }],
})
const audit = snapshot => auditSmmQaAftercare(snapshot)
const withChange = changes => { const f = fixture(); for (const [k,v] of Object.entries(changes)) f[k] = { ...f[k], ...v }; return f }

test("P29: accepted cancel ACK does not imply refund; valid synthetic record clean", () => {
  assert.deepEqual(audit(fixture()), [])
})
test("P29: accepted refill references accepted only for positive numeric ID", () => {
  const f = withChange({ attempt: { kind: "REFILL", reference: "938321" }, order: { status: "COMPLETED" } })
  assert.deepEqual(audit(f), [])
  f.order.status = "PARTIAL"; f.order.refundedVnd = 300
  assert.deepEqual(audit(f), [])
  f.attempt.reference = "0"
  assert.ok(audit(f).includes("INVALID_REFILL_REFERENCE"))
  f.attempt.reference = "<secret>"
  assert.ok(audit(f).includes("INVALID_REFILL_REFERENCE"))
  f.attempt.reference = null
  assert.ok(audit(f).includes("INVALID_REFILL_REFERENCE"))
})
test("P29: PREPARED cannot contain result; UNKNOWN cannot contain reference", () => {
  const f = withChange({ attempt: { phase: "PREPARED", resultRecordedAt: null } })
  assert.deepEqual(audit(f), [])
  f.attempt.reference = "111"
  assert.ok(audit(f).includes("PREPARED_WITH_RESULT"))
  f.attempt.reference = null; f.attempt.phase = "UNKNOWN"
  assert.ok(audit(f).includes("MISSING_RESULT_TIME"))
  f.attempt.resultRecordedAt = date; f.attempt.reference = "123"
  assert.ok(audit(f).includes("UNEXPECTED_REFERENCE"))
})
test("P29: invalid timestamps and phases always flagged", () => {
  const f = fixture(); f.attempt.phase = "REFUNDED"
  assert.ok(audit(f).includes("INVALID_AFTERCARE_PHASE"))
  f.attempt.phase = "ACCEPTED"; f.attempt.resultRecordedAt = new Date(NaN)
  assert.ok(audit(f).includes("MISSING_RESULT_TIME"))
  f.attempt.resultRecordedAt = date; f.attempt.attemptToken = "not-a-uuid"
  assert.ok(audit(f).includes("INVALID_ATTEMPT_TOKEN"))
  f.attempt.attemptToken = token; f.attempt.kind = "DELETE"
  assert.ok(audit(f).includes("INVALID_KIND"))
})
test("P29: does not trust mismatched user/provider/dispatch or real upstream ID", () => {
  const f = withChange({ order: { userId: "other", upstreamOrderId: "real-123" },
    dispatch: { providerId: "other", supplierRequestSent: true },
    attempt: { supplierRequestSent: true } })
  const errors = audit(f)
  for(const code of ["ORDER_OWNER_MISMATCH", "ORDER_NOT_ISOLATED_QA", "DISPATCH_OWNER_MISMATCH",
    "DISPATCH_NOT_SYNTHETIC_ACCEPTED", "AFTERCARE_SUPPLIER_SEND_UNSAFE"]) assert.ok(errors.includes(code))
})
test("P29: missing order/dispatch or unapproved status requires investigation", () => {
  const f = fixture(); f.order = null; f.dispatch = null
  assert.ok(audit(f).includes("MISSING_QA_ORDER"))
  assert.ok(audit(f).includes("MISSING_QA_DISPATCH"))
  const g = fixture(); g.order.status = "UNKNOWN_UPSTREAM"
  assert.ok(audit(g).includes("ORDER_STATUS_REVIEW_REQUIRED"))
})
test("P29: CAPTURE row absent, duplicated or wrong amount/status is detected", () => {
  const f = fixture(); f.operations = []
  assert.ok(audit(f).includes("CAPTURE_ROW_COUNT"))
  f.operations = fixture().operations.concat(fixture().operations)
  assert.ok(audit(f).includes("CAPTURE_ROW_COUNT"))
  f.operations = [{ ...fixture().operations[0], status: "PENDING", amountVnd: 900 }]
  assert.ok(audit(f).includes("CAPTURE_MISMATCH"))
  f.operations[0].amountVnd = 1000; f.operations[0].status = "APPLIED"; f.operations[0].businessKey = "wrong"
  assert.ok(audit(f).includes("CAPTURE_MISMATCH"))
})
test("P29: unsafe financial amounts / journal cross-user are rejected", () => {
  const f = withChange({ order: { chargedVnd: 999, refundedVnd: -1 } })
  assert.ok(audit(f).includes("INVALID_CAPTURED_AMOUNTS"))
  f.order.chargedVnd=1000; f.order.refundedVnd=0
  f.operations.push({ ...f.operations[0], kind: "REFUND", userId: "other" })
  assert.ok(audit(f).includes("JOURNAL_OWNER_MISMATCH"))
})
test("P29: error codes are unique and stable sorted", () => {
  const f = fixture(); f.order = null; f.operations = []
  const errors = audit(f)
  assert.deepEqual(errors, [...new Set(errors)].sort())
})
test("P29: audit CLI is opt-in/read-only and has no provider, model-write, or public API hook", () => {
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
  const src = read("scripts/smm-p29-aftercare-audit.ts")
  assert.match(src, /SMM_DB_PREFLIGHT_ACK[^\n]*"STAGING_READ_ONLY"/)
  assert.match(src, /mongoose\.set\("autoIndex", false\)/)
  assert.match(src, /mongoose\.set\("autoCreate", false\)/)
  assert.match(src, /readConcern: \{ level: "snapshot" \}/)
  assert.match(src, /nextCursor/)
  assert.match(src, /process\.exitCode = 2/)
  assert.doesNotMatch(src, /(?:callSmmProvider|https\.request|fetch\(|axios\.|createIndexes\(|insertOne\(|updateOne\(|findOneAndUpdate\(|deleteOne\(|\$set|\$inc)/)
  assert.match(read("package.json"), /smm:audit:aftercare:staging/)
  for (const path of ["src/trpc/routers/smm.router.ts", "src/trpc/routers/admin-smm.router.ts", "src/app/api/v2/route.ts"]) {
    assert.doesNotMatch(read(path), /smm-p29-aftercare-audit|auditSmmQaAftercare/)
  }
})

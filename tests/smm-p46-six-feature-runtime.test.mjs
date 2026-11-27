import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { parseHistoricalOrders, historicalDigest } from "../src/lib/smm/legacy-orders.ts"
import { authorizedSmmAdminRest } from "../src/lib/smm/admin-rest.ts"
import { makeSmmBatchPlan } from "../src/lib/smm/batch-plan.ts"

const order = { legacyOrderId: "hist_123", userId: "507f1f77bcf86cd799439011",
  serviceExternalId: "1234", link: "https://example.com/post/1", quantity: 100,
  amountVnd: 13500, status: "COMPLETED", placedAt: "2026-01-04T03:02:01.000Z" }
const exportData = orders => ({ format: "vnhost-smm-historical-orders-v1", sourceId: "migr_1",
  orders, sourceSha256: historicalDigest(orders) })
test("A10 accepts canonical historical records without wallet mutation fields", () => {
  const valid = parseHistoricalOrders(exportData([order]))
  assert.equal(valid.orders.length, 1)
  assert.equal(valid.orders[0].amountVnd, 13500)
})
test("A10 rejects legacy source tampering, duplicate ids, extra fields, unsafe links", () => {
  assert.throws(() => parseHistoricalOrders({ ...exportData([order]), sourceSha256: "f".repeat(64) }), /SHA256/)
  assert.throws(() => parseHistoricalOrders(exportData([order, order])), /DUPLICATE/)
  assert.throws(() => parseHistoricalOrders(exportData([{ ...order, apiKey: "secret" }])), /ROW_INVALID/)
  assert.throws(() => parseHistoricalOrders(exportData([{ ...order, link: "http://example.com" }])))
  assert.throws(() => parseHistoricalOrders(exportData([{ ...order, amountVnd: Number.MAX_SAFE_INTEGER }])), /ROW_INVALID/)
})
test("A10 offline CSV -> canonical historical orders requires explicit VND and user mapping", () => {
  const dir = mkdtempSync(join(tmpdir(), "smm-p46-convert-"))
  try {
    const input = join(dir, "input.csv"), mapping = join(dir, "map.json"), output = join(dir, "out.json")
    writeFileSync(input, 'order_id,legacy_user,service,link,quantity,charge_vnd,status,created_at_utc\n'+
      '123,old-user,100,https://example.com/a,100,12500,Completed,2026-01-04T03:02:01.000Z\n')
    writeFileSync(mapping, JSON.stringify({ sourceId: "panel_2026", columnMap: {
      legacyOrderId: "order_id", userId: "legacy_user", serviceExternalId: "service", link: "link",
      quantity: "quantity", amountVnd: "charge_vnd", status: "status", placedAt: "created_at_utc",
    }, userIdMap: { "old-user": "507f1f77bcf86cd799439011" }, statusMap: { Completed: "COMPLETED" } }))
    const script = new URL("../scripts/smm-p46-convert-legacy-orders.mjs", import.meta.url).pathname
    const ok = spawnSync(process.execPath, [script,input,mapping,output], { encoding: "utf8" })
    assert.equal(ok.status, 0, ok.stderr)
    const canonical = parseHistoricalOrders(JSON.parse(readFileSync(output,"utf8")))
    assert.equal(canonical.orders[0].amountVnd, 12500)
    assert.equal(canonical.orders[0].userId, "507f1f77bcf86cd799439011")
    const deniedOutput = join(dir, "denied.json")
    writeFileSync(input, 'order_id,legacy_user,service,link,quantity,charge_vnd,status,created_at_utc\n'+
      '123,old-user,100,https://example.com/a,100,1.25,Completed,2026-01-04T03:02:01.000Z\n')
    const denied = spawnSync(process.execPath, [script,input,mapping,deniedOutput], { encoding: "utf8" })
    assert.notEqual(denied.status, 0)
    assert.equal(existsSync(deniedOutput), false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
test("A12 rejects missing gate and mismatched IP, actor, token, method", () => {
  const env = { NODE_ENV: "production", SMM_MODE: "live", SMM_ADMIN_REST_ENABLED: "true",
    SMM_ADMIN_REST_ACTOR_ID: "507f1f77bcf86cd799439011", SMM_TRUSTED_CLIENT_IP_HEADER: "cf-connecting-ip",
    SMM_ADMIN_REST_ALLOWED_IPS: "192.0.2.1", SMM_ADMIN_REST_READ_TOKEN: "R".repeat(48),
    SMM_ADMIN_REST_WRITE_TOKEN: "W".repeat(48) }
  const h = (token, ip="192.0.2.1") => new Headers({ authorization: `Bearer ${token}`, "cf-connecting-ip": ip })
  assert.equal(authorizedSmmAdminRest(h(env.SMM_ADMIN_REST_READ_TOKEN), "GET", env), true)
  assert.equal(authorizedSmmAdminRest(h(env.SMM_ADMIN_REST_WRITE_TOKEN), "POST", env), true)
  assert.equal(authorizedSmmAdminRest(h(env.SMM_ADMIN_REST_READ_TOKEN), "POST", env), false)
  assert.equal(authorizedSmmAdminRest(h(env.SMM_ADMIN_REST_READ_TOKEN,"198.51.100.1"), "GET", env), false)
  assert.equal(authorizedSmmAdminRest(h(env.SMM_ADMIN_REST_READ_TOKEN), "GET", {...env, SMM_ADMIN_REST_ENABLED:"false"}), false)
  assert.equal(authorizedSmmAdminRest(h(env.SMM_ADMIN_REST_READ_TOKEN), "GET", {...env, SMM_ADMIN_REST_ACTOR_ID:""}), false)
  assert.equal(authorizedSmmAdminRest(h(env.SMM_ADMIN_REST_READ_TOKEN), "GET", {...env, SMM_ADMIN_REST_WRITE_TOKEN: env.SMM_ADMIN_REST_READ_TOKEN}), false)
})
test("A01/A02/A03 preserve schedule, child counts and total quantities", () => {
  const now = new Date("2026-11-25T00:00:00.000Z")
  const plan = makeSmmBatchPlan({ links: ["https://example.com/1", "https://example.com/2"],
    quantityPerLink: 201, runs: 3, intervalMinutes: 60, startAt: "2026-11-25T01:00:00.000Z",
    minQuantity: 10, maxQuantity: 100 }, now)
  assert.equal(plan.length, 6)
  assert.equal(plan.reduce((sum, line) => sum + line.quantity, 0), 402)
  assert.equal(plan[2].dueAt, "2026-11-25T03:00:00.000Z")
})
test("P46 integration surfaces retain atomic money+dispatch and due-time fences", () => {
  const source = filename => readFileSync(new URL(`../${filename}`, import.meta.url), "utf8")
  const batch = source("src/services/smm/live-batch.service.ts")
  const claim = source("src/services/smm/live-checkout.service.ts")
  const cloud = source("src/services/smm/child-panel-saas.service.ts")
  const gateway = source("src/services/smm/tenant-checkout.service.ts")
  const migration = source("scripts/smm-p46-create-six-feature-indexes.ts")
  const api = source("src/app/api/admin/smm/v1/route.ts")
  assert.match(batch, /session\.withTransaction/)
  for (const name of ["SmmOrder.create", "SmmWalletOperation.create", "SmmLiveDispatch.create", "SmmLiveBatch.create"]) assert.ok(batch.includes(name))
  assert.match(batch, /reservedMoney: amount/)
  assert.match(claim, /notBefore: \{ \$lte: new Date\(\) \}/)
  assert.match(cloud, /state: "PROVISIONING"/)
  assert.match(cloud, /result\.ssl\?\.status === "active" && dnsValid/)
  assert.match(gateway, /tenantId: String\(tenant\._id\)/)
  assert.match(claim, /SmmTenantCheckout\.create\(\[\{/)
  assert.match(migration, /smm-p46-create-six-feature-indexes/)
  assert.match(api, /assertSmmAdminPermission/)
})


test("P46 A01-A03 user UI exposes durable live checkout and safe unsent cancellation", () => {
  const page = readFileSync(new URL("../src/app/smm/plan/page.tsx", import.meta.url), "utf8")
  const batch = readFileSync(new URL("../src/services/smm/live-batch.service.ts", import.meta.url), "utf8")
  assert.match(page, /smmLive\.placeBatch/)
  assert.match(page, /smmLive\.cancelBatch/)
  assert.match(page, /clientBatchKey/)
  assert.match(batch, /state: "CANCELED_UNSENT"/)
  assert.match(batch, /SmmWalletOperation\.create\(ids\.map/)
  assert.match(batch, /reservedMoney: -Number\(total\)/)
  assert.match(batch, /modifiedCount !== ids\.length/)
})

test("P46 A11 checkout fences tenant suspension and key rotation in money transaction", () => {
  const checkout = readFileSync(new URL("../src/services/smm/live-checkout.service.ts", import.meta.url), "utf8")
  const route = readFileSync(new URL("../src/app/api/child-smm/v1/route.ts", import.meta.url), "utf8")
  const page = readFileSync(new URL("../src/app/smm/child/page.tsx", import.meta.url), "utf8")
  assert.match(checkout, /SmmTenant\.updateOne\(\{ _id: tenantId/)
  assert.match(checkout, /SmmTenantApiKey\.updateOne\(\{ _id: tenantApiKeyId!/)
  assert.match(checkout, /checkoutMutationSeq: 1/)
  assert.match(route, /executeTenantCheckout\(tenant, owner, keyId, command\.data\)/)
  assert.match(page, /provisionChildTls/)
  assert.match(page, /rotateChildCheckoutKey/)
  assert.match(page, /revokeChildCheckoutKey/)
})

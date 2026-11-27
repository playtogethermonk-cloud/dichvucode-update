import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { classifyLiveAftercareReply, liveAftercareConfigured, liveAftercarePayloadHash } from "../src/lib/smm/live-aftercare.ts"
const read = filename => readFileSync(new URL(`../${filename}`, import.meta.url), "utf8")
const ids = { requestId: "a".repeat(24), orderId: "b".repeat(24),
  userId: "c".repeat(24), providerId: "d".repeat(24), kind: "CANCEL", upstreamOrderId: "987654" }

test("P45.5: only an explicit accepted numeric supplier ticket is ACKNOWLEDGED", () => {
  assert.deepEqual(classifyLiveAftercareReply("CANCEL", { cancel: 1 }),
    { outcome: "ACKNOWLEDGED", supplierTicket: "1", retry: false })
  assert.deepEqual(classifyLiveAftercareReply("REFILL", { refill: "123456" }),
    { outcome: "ACKNOWLEDGED", supplierTicket: "123456", retry: false })
  for (const [kind, raw] of [["CANCEL", { cancel: true }], ["CANCEL", { cancel: "ok" }],
    ["REFILL", { refill: 0 }], ["REFILL", { refill: -1 }],
    ["CANCEL", { cancel: 1, error: "accepted later" }], ["REFILL", { error: "not supported" }],
    ["REFILL", null], ["CANCEL", []], ["REFILL", { refill: "01" }]]) {
    assert.deepEqual(classifyLiveAftercareReply(kind, raw), { outcome: "UNKNOWN", retry: false })
  }
})
test("P45.5: aftercare payload hash binds order, provider, user, and kind", () => {
  const digest = liveAftercarePayloadHash(ids)
  assert.match(digest, /^[a-f0-9]{64}$/)
  for (const [key, value] of [["requestId", "e".repeat(24)], ["orderId", "f".repeat(24)],
    ["userId", "e".repeat(24)], ["providerId", "f".repeat(24)],
    ["kind", "REFILL"], ["upstreamOrderId", "987655"]]) {
    assert.notEqual(liveAftercarePayloadHash({ ...ids, [key]: value }), digest)
  }
  for (const [key,value] of [["upstreamOrderId", "../../secret"], ["orderId", "invalid"],
    ["kind", "REPLAY"]]) assert.throws(() => liveAftercarePayloadHash({ ...ids, [key]: value }))
})
test("P45.5: no live worker without all production gates", () => {
  const env = { nodeEnv: "production", mode: "live", checkout: "true", send: "true", aftercare: "true",
    workerSecret: "s".repeat(48), allowlist: "panel.example.net" }
  assert.equal(liveAftercareConfigured(env), true)
  for (const [key,value] of [["nodeEnv", "development"], ["mode", "mock"],
    ["checkout", "false"], ["send", "false"], ["aftercare", "false"],
    ["workerSecret", "x"], ["allowlist", ""]]) assert.equal(liveAftercareConfigured({ ...env, [key]: value }), false)
})
test("P45.5: admin review persists durable outbox atomically with request approval", () => {
  const service = read("src/services/smm/aftercare.service.ts")
  assert.match(service, /await assertLiveAftercareDatabase\(\)/)
  assert.match(service, /withTransaction\(async \(\) =>/)
  assert.match(service, /SmmLiveAftercareDispatch\.create\(/)
  assert.match(service, /request\.status = decision/)
  assert.match(service, /state: "PENDING"/)
  assert.match(service, /SmmLiveDispatch\.findOne\(/)
})
test("P45.5: only unclaimed supplier writes are dequeued; no worker replay or wallet changes", () => {
  const worker = read("src/services/smm/live-aftercare.service.ts")
  assert.match(worker, /findOneAndUpdate\(\{ state: "PENDING" \}/)
  assert.match(worker, /state: "CLAIMED", claimToken/)
  assert.match(worker, /state: "UNKNOWN"/)
  assert.match(worker, /sendLiveProviderWrite/)
  assert.doesNotMatch(worker, /LogBalance|SmmWalletOperation|\$inc:\s*\{\s*money/)
  const route = read("src/app/api/internal/smm/live-aftercare/route.ts")
  assert.match(route, /export async function POST/)
  assert.doesNotMatch(route, /export async function GET/)
  assert.match(route, /validLiveWorkerToken/)
})
test("P45.5: indexes prevent two outbound attempts of the same kind per order", () => {
  const schema = read("src/models/smm-live-aftercare-dispatch.model.ts")
  const migration = read("scripts/smm-p45-create-live-indexes.ts")
  for (const source of [schema, migration]) {
    assert.match(source, /orderId: 1, kind: 1/)
    assert.match(source, /requestId: 1/)
    assert.match(source, /unique: true/)
  }
})
test("P45.5: isolated MongoDB CI checks outbox approval, double-submit and rollback without NCC", () => {
  const ci = read("scripts/smm-p45-live-aftercare-ci.ts")
  const workflow = read(".github/workflows/smm-p37-ephemeral-replica-set.yml")
  assert.match(ci, /ISOLATED_P45_AFTERCARE_RS0_CI_ONLY/)
  assert.match(ci, /127\.0\.0\.1:27017\/\${DB}/)
  assert.match(ci, /duplicate-rejected-and-rolled-back/)
  assert.match(ci, /supplierHttpCalls: 0/)
  assert.doesNotMatch(ci, /sendLiveProviderWrite|runOneLiveSmmAftercare|dropDatabase\(/)
  assert.match(workflow, /npm run smm:ci:live-aftercare/)
  assert.match(workflow, /P45\.5 live-aftercare approval\/rollback on isolated MongoDB/)
})

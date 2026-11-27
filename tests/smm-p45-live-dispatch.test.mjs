import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { assertLiveCheckoutConfig, assertLiveOrderAmount, assertLiveOrderKey,
  classifyLiveAddReply, classifyLiveTransportError, liveOrderFingerprint, validLiveWorkerToken } from "../src/lib/smm/live-dispatch.ts"
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
const working = { nodeEnv: "production", mode: "live", checkout: "true", send: "true",
  allowlist: "panel.example.net", workerSecret: "A".repeat(48) }
const intent = { userId: "a".repeat(24), serviceId: "b".repeat(24), targetLink: "https://example.com/abc#comment", quantity: 100 }
test("P45 refuses live checkout without all production flags, allowlisted provider and cron secret", () => {
  assert.doesNotThrow(() => assertLiveCheckoutConfig(working))
  for (const [key, value] of Object.entries({ nodeEnv: "development", mode: "mock", checkout: "false", send: "false",
    allowlist: "", workerSecret: "weak" })) {
    assert.throws(() => assertLiveCheckoutConfig({ ...working, [key]: value }))
  }
})
test("P45 idempotency uses canonical target URL and rejects malformed quantities or IDs", () => {
  const a = liveOrderFingerprint(intent)
  assert.equal(a, liveOrderFingerprint({ ...intent, targetLink: "https://example.com/abc" }))
  assert.notEqual(a, liveOrderFingerprint({ ...intent, quantity: 101 }))
  assert.notEqual(liveOrderFingerprint({ ...intent, expectedTotalVnd: 200 }),
    liveOrderFingerprint({ ...intent, expectedTotalVnd: 201 }))
  assert.throws(() => liveOrderFingerprint({ ...intent, expectedTotalVnd: 0 }))
  assert.throws(() => liveOrderFingerprint({ ...intent, userId: "no" }))
  assert.throws(() => liveOrderFingerprint({ ...intent, quantity: 0 }))
  assert.throws(() => liveOrderFingerprint({ ...intent, targetLink: "http://127.0.0.1/secret" }))
})
test("P45 VND amount and idempotency key must be bounded, positive, safe integers", () => {
  assert.equal(assertLiveOrderAmount(10), 10)
  for (const value of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => assertLiveOrderAmount(value))
  }
  assert.doesNotThrow(() => assertLiveOrderKey("abcde12345"))
  assert.throws(() => assertLiveOrderKey("short"))
})
test("P45 only definite upstream order ID means accepted; errors and timeouts are UNKNOWN/no-retry", () => {
  assert.deepEqual(classifyLiveAddReply({ order: 123 }), { outcome: "ACCEPTED", orderId: "123", retry: false })
  for (const bad of [{ error: "failed" }, { order: 0 }, { order: 123, error: "but failed" }, null, []]) {
    const result = classifyLiveAddReply(bad)
    assert.equal(result.outcome, "UNKNOWN")
    assert.equal(result.retry, false)
  }
  assert.deepEqual(classifyLiveTransportError(), { outcome: "UNKNOWN", reason: "TRANSPORT_FAILURE", retry: false })
})
test("P45 cron bearer requires high-entropy secret and constant-time matching", () => {
  const secret = "A".repeat(48)
  assert.equal(validLiveWorkerToken("Bearer "+secret, secret), true)
  for (const [provided, expected] of [[null, secret], ["Bearer "+secret.slice(1), secret], ["Bearer "+secret, "short"],
    [secret, secret], ["Basic "+secret, secret]]) assert.equal(validLiveWorkerToken(provided, expected), false)
})
test("P45 production database and one-shot outbox are separate from QA paths", () => {
  const service = read("src/services/smm/live-checkout.service.ts")
  const model = read("src/models/smm-live-dispatch.model.ts")
  const provider = read("src/services/smm/live-provider-write.ts")
  const route = read("src/app/api/internal/smm/live-dispatch/route.ts")
  const migration = read("scripts/smm-p45-create-live-indexes.ts")
  assert.match(service, /withTransaction\(/)
  assert.match(service, /qaSandbox: false/)
  assert.match(service, /SmmLiveDispatch\.create/)
  assert.match(service, /state: "CLAIMED"/)
  assert.match(service, /state: "UPSTREAM_ACCEPTED"/)
  assert.match(service, /dispatch\.state = "UNKNOWN"/)
  assert.match(service, /dispatch.state = "SETTLED"/)
  assert.match(service, /LogBalance\.create/)
  assert.match(service, /SmmWalletOperation\.create/)
  assert.doesNotMatch(service, /setTimeout\(|retry.*sendLiveProviderWrite/)
  assert.match(model, /schema\.index\(\{ orderId: 1 \}, \{ unique: true \}\)/)
  assert.match(provider, /rejectUnauthorized: true/)
  assert.match(provider, /publicProviderIp/)
  assert.match(route, /validLiveWorkerToken/)
  assert.doesNotMatch(route, /export async function GET/)
  assert.match(migration, /BACKUP_CONFIRMED_P45/)
  assert.match(read("src/trpc/routers/_app.ts"), /smmLive: smmLiveRouter/)
})

import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { smmManualApiEnabled, smmManualApiAuthorized, validateSmmManualReview } from "../src/lib/smm/manual-api.ts"
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const safe = { nodeEnv: "development", mode: "mock", enabled: "STAGING_ONLY_I_ACCEPT", checkout: "false", expectedDb: "vnhost_staging", connectedDb: "vnhost_staging" }

test("A12 QA-only gate rejects production, wrong DB, and checkout-enabled", () => {
  assert.equal(smmManualApiEnabled(safe), true)
  assert.equal(smmManualApiEnabled({ ...safe, nodeEnv: "production" }), false)
  assert.equal(smmManualApiEnabled({ ...safe, connectedDb: "vnhost_prod" }), false)
  assert.equal(smmManualApiEnabled({ ...safe, checkout: "true" }), false)
})
test("A12 bearer secret authentication rejects malformed or weak tokens", () => {
  const secret = "a-very-long-manual-api-secret-for-qa-only!"
  assert.equal(smmManualApiAuthorized(`Bearer ${secret}`, secret), true)
  assert.equal(smmManualApiAuthorized(`Bearer ${secret}x`, secret), false)
  assert.equal(smmManualApiAuthorized(secret, secret), false)
  assert.equal(smmManualApiAuthorized(`Bearer ${secret}`, "abc"), false)
})
test("A12 strict manual review input and idempotency keys", () => {
  const base = { orderId: "a".repeat(24), requestId: "manual-request-003", note: "Cần kiểm tra trạng thái NCC" }
  assert.deepEqual(validateSmmManualReview(base), base)
  assert.throws(() => validateSmmManualReview({ ...base, refundedVnd: 10 }))
  assert.throws(() => validateSmmManualReview({ ...base, requestId: "short" }))
  assert.throws(() => validateSmmManualReview({ ...base, orderId: "bad" }))
})
test("A12 endpoint has no direct financial or provider mutation", () => {
  const service = source("src/services/smm/manual-api.service.ts")
  assert.match(service, /qaSandbox: true/)
  assert.doesNotMatch(service, /balance\.service|callSmmProvider|from\s+["\x27]@\/models\/user\.model|chargedVnd:\s*\d+[\s,}]*\}/)
  assert.match(source("src/app/api/internal/smm/manual-orders/route.ts"), /smmManualApiAuthorized/)
  assert.match(source(".env.example"), /SMM_MANUAL_API_ENABLED=false/)
})

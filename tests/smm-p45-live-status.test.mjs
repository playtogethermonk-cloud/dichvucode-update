import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { liveStatusReadEnabled, liveStatusReadPlan, liveStatusWorkerAuthorized,
  LIVE_STATUS_BATCH_LIMIT, smmStatusPollFailureSchedule } from "../src/lib/smm/live-status.ts"
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8")
const config = { nodeEnv: "production", mode: "live", checkout: "true", send: "true",
  enabled: "true", allowlist: "provider.example.com", secret: "S".repeat(48) }

test("P45.2 live status reads can run WITH checkout on but require independent secret + all flags", () => {
  assert.equal(liveStatusReadEnabled(config), true)
  for (const [key, value] of Object.entries({ nodeEnv: "development", mode: "mock", checkout: "false",
    send: "false", enabled: "false", allowlist: "", secret: "weak" })) {
    assert.equal(liveStatusReadEnabled({ ...config, [key]: value }), false, key)
  }
})
test("P45.2 independent bearer must match exactly", () => {
  assert.equal(liveStatusWorkerAuthorized("Bearer "+config.secret, config.secret), true)
  for (const header of [null, config.secret, "Bearer "+"S".repeat(47), "Bearer "+"X".repeat(48)]) {
    assert.equal(liveStatusWorkerAuthorized(header, config.secret), false)
  }
})
test("P45.2 active NCC status tracks without financial or canonical mutation", () => {
  const result = liveStatusReadPlan("PROCESSING", "PROCESSING", new Date("2026-01-01T00:00:00.000Z"))
  assert.equal(result.decision, "TRACK")
  assert.equal(result.pollPausedForReview, false)
  assert.equal(result.walletChanged, false)
  assert.equal(result.canonicalOrderChanged, false)
  assert.ok(result.nextProviderPollAt > new Date("2026-01-01T00:00:00.000Z"))
})
test("P45.2 terminal/ambiguous NCC statuses pause for manual financial reconciliation", () => {
  for (const status of ["COMPLETED", "PARTIAL", "CANCELED", "FAILED", "UNKNOWN"]) {
    const plan = liveStatusReadPlan("PROCESSING", status, new Date())
    assert.equal(plan.decision, "REVIEW", status)
    assert.equal(plan.pollPausedForReview, true)
    assert.equal(plan.nextProviderPollAt, null)
    assert.equal(plan.walletChanged, false)
  }
})
test("P45.2 errors back off, not retry immediately or infinitely", () => {
  const now = new Date("2026-01-01T00:00:00.000Z")
  const first = smmStatusPollFailureSchedule(0, now)
  const late = smmStatusPollFailureSchedule(20, now)
  assert.equal(first.pollFailureCount, 1)
  assert.equal(first.nextProviderPollAt.getTime() - now.getTime(), 60_000)
  assert.ok(late.nextProviderPollAt.getTime() - now.getTime() <= 60 * 60_000)
})
test("P45.2 status worker is a read-only upstream and durable evidence-only path", () => {
  const code = read("src/services/smm/live-status.service.ts")
  const endpoint = read("src/app/api/internal/smm/live-status/route.ts")
  const admin = read("src/trpc/routers/admin-smm.router.ts")
  assert.match(code, /callSmmProvider\(provider, "status"/)
  assert.match(code, /state: "SETTLED"/)
  assert.match(code, /chargedVnd: \{ \$gt: 0 \}/)
  assert.match(code, /pollLeaseUntil/)
  assert.match(code, /SmmProviderObservation\.updateOne/)
  assert.doesNotMatch(code, /import [^\n]*from ["\x27][^"\x27]*(?:live-provider-write|staging-finance)|await sendLiveProviderWrite\(|LogBalance\.create\(|SmmWalletOperation\.create\(|User\.findOneAndUpdate\(/)
  assert.doesNotMatch(code, /\$set: \{ status: "COMPLETED"|\$set: \{ status: "CANCELED"/)
  assert.match(endpoint, /export async function POST/)
  assert.doesNotMatch(endpoint, /export async function GET/)
  assert.match(admin, /pollLiveProviderStatus: adminProcedure/)
  assert.match(admin, /assertSmmAdminPermission\(String\(ctx.user\._id\), "orders\.review"\)/)
  assert.equal(LIVE_STATUS_BATCH_LIMIT, 5)
})
test("P45.2 migration provisions unique order+evidence index, ZIP env retains separate worker key", () => {
  assert.match(read("scripts/smm-p45-create-live-indexes.ts"), /orderId: 1, observationHash: 1/)
  assert.match(read("src/models/smm-provider-observation.model.ts"), /unique: true/)
  assert.match(read(".env"), /SMM_LIVE_STATUS_POLL_ENABLED=true/)
  assert.match(read(".env"), /SMM_LIVE_STATUS_WORKER_SECRET=\n/)
})

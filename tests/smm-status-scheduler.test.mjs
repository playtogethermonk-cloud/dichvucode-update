import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import {
  smmSchedulerBearerAuthorized, smmStatusSchedulerEnabled, smmNextStatusPoll,
  smmStatusPollFailureSchedule, SMM_SCHEDULED_POLL_BATCH_LIMIT,
} from "../src/lib/smm/status-scheduler.ts"
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
const secret = "0123456789abcdefghijklmnopqrstuvwxyzABCDEF"

test("scheduled status polling is disabled unless ALL four gates are explicitly enabled", () => {
  const yes = { mode: "live", reconciliation: "true", checkout: "false", scheduler: "true" }
  assert.equal(smmStatusSchedulerEnabled(yes), true)
  for (const [key, value] of [["mode", "mock"], ["reconciliation", "false"], ["checkout", "true"], ["scheduler", "false"]]) {
    assert.equal(smmStatusSchedulerEnabled({ ...yes, [key]: value }), false)
  }
  assert.equal(smmStatusSchedulerEnabled({}), false)
})
test("cron bearer cannot use weak keys, missing keys, query-string secrets or malformed headers", () => {
  assert.equal(smmSchedulerBearerAuthorized(`Bearer ${secret}`, secret), true)
  assert.equal(smmSchedulerBearerAuthorized(`Bearer ${secret}`, undefined), false)
  assert.equal(smmSchedulerBearerAuthorized(`Bearer ${secret}`, "short"), false)
  assert.equal(smmSchedulerBearerAuthorized(`Bearer ${secret}x`, secret), false)
  assert.equal(smmSchedulerBearerAuthorized(`Basic ${secret}`, secret), false)
  assert.equal(smmSchedulerBearerAuthorized(secret, secret), false)
  assert.equal(smmSchedulerBearerAuthorized(null, secret), false)
  assert.equal(smmSchedulerBearerAuthorized(`Bearer ${secret}`, `${secret} `), false)
})
test("terminal/unknown provider status is held for human review; tracking has minimum interval", () => {
  const now = new Date("2026-11-22T05:00:00Z")
  assert.deepEqual(smmNextStatusPoll({ decision: "REVIEW", now }), { nextProviderPollAt: null, pollPausedForReview: true })
  assert.deepEqual(smmNextStatusPoll({ decision: "MATCHED", now }), { nextProviderPollAt: null, pollPausedForReview: false })
  const next = smmNextStatusPoll({ decision: "TRACK", now })
  assert.equal(next.pollPausedForReview, false)
  assert.equal(next.nextProviderPollAt.getTime() - now.getTime(), 300000)
  assert.throws(() => smmNextStatusPoll({ decision: "TRACK", now: new Date("invalid") }))
})
test("failures back off without unbounded retry or overflow", () => {
  const now = new Date("2026-11-22T05:00:00Z")
  assert.equal(smmStatusPollFailureSchedule(0, now).nextProviderPollAt.getTime() - now.getTime(), 60000)
  assert.equal(smmStatusPollFailureSchedule(2, now).nextProviderPollAt.getTime() - now.getTime(), 240000)
  assert.equal(smmStatusPollFailureSchedule(20, now).nextProviderPollAt.getTime() - now.getTime(), 3600000)
  assert.equal(smmStatusPollFailureSchedule(-1, now).pollFailureCount, 1)
})
test("worker is bounded, sequential, excludes sandbox and cannot mutate wallet/canonical status", () => {
  assert.equal(SMM_SCHEDULED_POLL_BATCH_LIMIT, 5)
  const worker = read("src/services/smm/status-scheduler.service.ts")
  const model = read("src/models/smm-order.model.ts")
  const route = read("src/app/api/internal/smm/poll-status/route.ts")
  const reconciliation = read("src/services/smm/reconciliation.service.ts")
  assert.match(worker, /qaSandbox: \{ \$ne: true \}/)
  assert.match(worker, /upstreamOrderId: \{ \$type: "string" \}/)
  assert.match(worker, /pollPausedForReview: \{ \$ne: true \}/)
  assert.match(worker, /\.limit\(SMM_SCHEDULED_POLL_BATCH_LIMIT\)/)
  assert.match(worker, /for \(const candidate of candidates\)/)
  assert.doesNotMatch(worker, /\b(?:User|LogBalance|SmmWalletOperation|qaFinishSmmOrder)\b/)
  assert.match(worker, /error.code === "CONFLICT"/)
  assert.match(worker, /skippedLocked/)
  assert.match(model, /nextProviderPollAt/)
  assert.match(model, /pollPausedForReview/)
  assert.match(reconciliation, /if \(order\.pollPausedForReview\)/)
  assert.match(reconciliation, /schedule\.nextProviderPollAt = null/)
  assert.match(route, /smmSchedulerBearerAuthorized/)
  assert.doesNotMatch(route, /request\.url|searchParams|CRON_SECRET/)
  assert.match(read(".env.example"), /SMM_STATUS_SCHEDULER_ENABLED=false/)
  if (existsSync(new URL("../vercel.json", import.meta.url))) {
    assert.doesNotMatch(read("vercel.json"), /internal\/smm\/poll-status/)
  }
})

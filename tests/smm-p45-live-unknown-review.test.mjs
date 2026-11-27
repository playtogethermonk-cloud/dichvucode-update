import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { validateLiveReviewInput, canReviewLiveUnknown, liveReviewFingerprint,
  isSeparateLiveApprover, liveHeldJournalIntact, LIVE_REVIEW_CLAIM_STALE_MS } from "../src/lib/smm/live-review.ts"
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8")
const orderId = "a".repeat(24), dispatchId = "b".repeat(24), userId = "c".repeat(24)
const ref = "NCC-CASE-2026-000123"
const claimedAt = new Date("2026-11-24T00:00:00.000Z")
const ready = { state: "UNKNOWN", orderStatus: "UNKNOWN_UPSTREAM", qaSandbox: false,
  chargedVnd: 0, refundedVnd: 0, reservedVnd: 1500,
  claimToken: "claim-12345678901234567", claimedAt,
  now: new Date(claimedAt.getTime()+LIVE_REVIEW_CLAIM_STALE_MS+1) }
const row = { businessKey: `smm:${orderId}:RESERVE`, userId, kind: "RESERVE", status: "APPLIED", amountVnd: 1500 }
test("P45.3 supplier evidence: accepted requires genuine ID, rejected forbids any", () => {
  assert.deepEqual(validateLiveReviewInput({ decision: "PROVIDER_ACCEPTED", evidenceRef: ref, upstreamOrderId: " 1234 " }),
    { decision: "PROVIDER_ACCEPTED", evidenceRef: ref, upstreamOrderId: "1234" })
  assert.deepEqual(validateLiveReviewInput({ decision: "NO_UPSTREAM_ORDER", evidenceRef: ref }),
    { decision: "NO_UPSTREAM_ORDER", evidenceRef: ref, upstreamOrderId: null })
  for (const bad of [undefined, "", "0", "http://localhost/", "123 456"]) {
    assert.throws(() => validateLiveReviewInput({ decision: "PROVIDER_ACCEPTED", evidenceRef: ref, upstreamOrderId: bad }))
  }
  assert.throws(() => validateLiveReviewInput({ decision: "NO_UPSTREAM_ORDER", evidenceRef: ref, upstreamOrderId: "1234" }))
  assert.throws(() => validateLiveReviewInput({ decision: "REFUND", evidenceRef: ref }))
  for (const evidenceRef of ["short", "contains spaces", "token=abc&secret=xyz"])
    assert.throws(() => validateLiveReviewInput({ decision: "NO_UPSTREAM_ORDER", evidenceRef }))
})
test("P45.3 only stale and truly held production intent can be manually resolved", () => {
  assert.equal(canReviewLiveUnknown(ready), true)
  assert.equal(canReviewLiveUnknown({ ...ready, state: "CLAIMED", orderStatus: "SUBMITTING" }), true)
  for (const change of [
    { qaSandbox: true }, { state: "PENDING" }, { state: "SETTLED" },
    { orderStatus: "PROCESSING" }, { chargedVnd: 1500 }, { refundedVnd: 1 },
    { reservedVnd: 0 }, { claimToken: null }, { claimedAt: null },
    { now: new Date(claimedAt.getTime()+LIVE_REVIEW_CLAIM_STALE_MS-1) },
  ]) assert.equal(canReviewLiveUnknown({ ...ready, ...change }), false, JSON.stringify(change))
})
test("P45.3 same-admin and malformed IDs cannot approve their own proposal", () => {
  assert.equal(isSeparateLiveApprover(userId, orderId), true)
  assert.equal(isSeparateLiveApprover(userId, userId), false)
  assert.equal(isSeparateLiveApprover(userId.toUpperCase(), userId), false)
  assert.equal(isSeparateLiveApprover("admin", orderId), false)
})
test("P45.3 digest binds claim token, exact external proof, decision and order", () => {
  const base = { orderId, dispatchId, claimToken: ready.claimToken,
    decision: "PROVIDER_ACCEPTED", upstreamOrderId: "1234", evidenceRef: ref }
  const digest = liveReviewFingerprint(base)
  assert.match(digest, /^[a-f0-9]{64}$/)
  for (const change of [{ orderId: userId }, { dispatchId: userId }, { claimToken: "other" },
    { decision: "NO_UPSTREAM_ORDER" }, { upstreamOrderId: null }, { evidenceRef: "NCC-CASE-2026-000124" }]) {
    assert.notEqual(liveReviewFingerprint({ ...base, ...change }), digest)
  }
})
test("P45.3 must audit the entire reserve journal rather than one matching row", () => {
  assert.equal(liveHeldJournalIntact({ orderId, userId, amount: 1500, rows: [row] }), true)
  for (const rows of [[], [row, row], [{ ...row, kind: "CAPTURE" }],
    [{ ...row, businessKey: "incorrect" }], [{ ...row, userId: orderId }],
    [{ ...row, amountVnd: 1499 }], [{ ...row, status: "PENDING" }]]) {
    assert.equal(liveHeldJournalIntact({ orderId, userId, amount: 1500, rows }), false)
  }
})
test("P45.3 live review: real DB transaction, unique evidence and atomic wallet release", () => {
  const service = read("src/services/smm/live-review.service.ts")
  const model = read("src/models/smm-live-review.model.ts")
  const migration = read("scripts/smm-p45-create-live-indexes.ts")
  const router = read("src/trpc/routers/admin-smm.router.ts")
  assert.match(service, /await session\.withTransaction/)
  assert.match(service, /isSeparateLiveApprover/)
  assert.match(service, /requireHeldUnknown\(orderId, session\)/)
  assert.match(service, /liveHeldJournalIntact/)
  assert.match(service, /reservedMoney: -amount/)
  assert.match(service, /kind: "RELEASE"/)
  assert.match(service, /dispatch\.state = "RESOLVED_NO_ORDER"/)
  assert.match(service, /dispatch\.state = "UPSTREAM_ACCEPTED"/)
  assert.doesNotMatch(service, /sendLiveProviderWrite\(|callSmmProvider\(|LogBalance\.create\(/)
  assert.match(model, /schema\.index\(\{ orderId: 1 \}, \{ unique: true \}\)/)
  assert.match(migration, /SmmLiveReview\.collection\.createIndex/)
  assert.match(migration, /providerId: 1, upstreamOrderId: 1/)
  assert.match(router, /proposeLiveUnknown: adminProcedure/)
  assert.match(router, /approveLiveUnknown: adminProcedure/)
  assert.match(router, /"orders.review"/)
})
test("P45.3 one-shot worker cannot overwrite a manually approved supplier ID", () => {
  const worker = read("src/services/smm/live-checkout.service.ts")
  assert.match(worker, /state: "CLAIMED", claimToken: input\.claimToken/)
  assert.match(worker, /throw new Error\("Phiếu NCC đã được đối soát hoặc thay đổi/)
  assert.match(worker, /await session\.withTransaction\(async \(\) => \{/)
  assert.match(worker, /upstreamOrderId: \{ \$exists: false \}/)
  assert.match(worker, /const pendingSettlement = await SmmLiveDispatch\.findOne\(\{ state: "UPSTREAM_ACCEPTED" \}\)/)
})
test("P45.3 ZIP environment includes required review flag (never QA review gate)", () => {
  assert.match(read(".env"), /SMM_LIVE_UNKNOWN_REVIEW_ENABLED=true/)
  assert.match(read(".env.example"), /SMM_LIVE_UNKNOWN_REVIEW_ENABLED=false/)
})

/**
 * P27: ONE-SHOT SYNTHETIC worker smoke. Requires isolated MongoDB replica-set staging.
 * NO NCC HTTP, no supplier keys, no checkout. Never auto-retries claimed work.
 * Keeps staging ledger evidence (does not auto-delete). Flags are all opt-in.
 *
 * NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false \
 * SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_DISPATCH_WORKER_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_P27_WORKER_ACK=STAGING_P27_WRITES_ARE_OK \
 * SMM_P27_CRASH_PROBE_ACK=STAGING_P27_CRASH_IS_OK \
 * SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging MONGODB_URI=... \
 * npm run smm:smoke:worker:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { assertDispatchQaGate, qaPrepareSmmDispatch } from "../src/services/smm/dispatch-qa.service"
import { qaReserveSmmOrder, qaFinishSmmOrder } from "../src/services/smm/staging-finance.service"
import {
  assertSmmQaWorkerGate, qaRunOneSyntheticSmmDispatch,
  qaQuarantineStaleSmmWorkerClaim,
} from "../src/services/smm/dispatch-worker-qa.service"
import { qaProposeUnknownSmmResolution, qaApproveUnknownSmmResolution } from "../src/services/smm/unknown-review-qa.service"
import { SmmDispatchAttempt } from "../src/models/smm-dispatch-attempt.model"
import { SmmDispatchReview } from "../src/models/smm-dispatch-review.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmOrder } from "../src/models/smm-order.model"
import { User } from "../src/models/user.model"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit"
import { SMM_QA_WORKER_STALE_MS } from "../src/lib/smm/dispatch-worker-qa"
import type { SmmMockAddScenario } from "../src/lib/smm/upstream-add-protocol"

function assert(value: unknown, description: string): asserts value {
  if (!value) throw new Error(description)
}
async function mustReject(fn: () => Promise<unknown>, description: string) {
  try { await fn() } catch { return }
  throw new Error(`Must reject: ${description}`)
}
async function verifyLedger(orderId: string) {
  const order = await SmmOrder.findById(orderId).lean()
  assert(order && order.qaSandbox, "Staging order missing")
  const ops = await SmmWalletOperation.find({ orderId }).lean()
  const attempt = await SmmDispatchAttempt.findOne({ orderId }).lean()
  const review = await SmmDispatchReview.findOne({ orderId }).lean()
  const wallet = await User.collection.findOne({ _id: order.userId }, {
    projection: { [`balanceReservations.${orderId}`]: 1 },
  })
  const reservation = (wallet?.balanceReservations as Record<string, { amount: number; status: string }> | undefined)?.[orderId] ?? null
  const errors = auditSmmQaLedger(order, ops, reservation, attempt, review)
  assert(errors.length === 0, `QA ledger inconsistent: ${errors.join(",")}`)
  assert(attempt?.supplierRequestSent === false, "Worker must not contact supplier")
  assert(ops.filter(x => x.kind === "RESERVE").length === 1, "Duplicate hold")
  return { order, attempt, ops }
}
async function settleUnknown(orderId: string, decision: "ACCEPTED" | "REJECTED", first: string, second: string) {
  const input = { orderId, adminId: first, decision, evidenceRef: `QA-P27_${randomUUID().replaceAll("-", "")}` }
  await qaProposeUnknownSmmResolution(input)
  await mustReject(() => qaApproveUnknownSmmResolution(input), "self approval")
  const result = await qaApproveUnknownSmmResolution({ ...input, adminId: second })
  assert(result.state === "APPROVED", "Independent review failed")
  assert((await qaApproveUnknownSmmResolution({ ...input, adminId: second })).idempotent, "Repeated approval mutated ledger")
}
async function oneScenario(userId: string, serviceId: string, first: string, second: string, scenario: SmmMockAddScenario) {
  const reservation = await qaReserveSmmOrder({
    userId, serviceId, quantity: 100,
    targetLink: "https://example.com/smm-p27-qa-only",
    clientIdempotencyKey: `p27-${randomUUID().replaceAll("-", "")}`,
  })
  const prepared = await qaPrepareSmmDispatch(userId, reservation.orderId)
  const competing = await Promise.all([
    qaRunOneSyntheticSmmDispatch({ orderId: reservation.orderId, scenario }),
    qaRunOneSyntheticSmmDispatch({ orderId: reservation.orderId, scenario }),
  ])
  assert(competing.filter(r => r.claimed).length === 1, "More than one worker won the claim")
  assert(competing.filter(r => !r.claimed).length === 1, "Losing worker was not fenced")
  const repeated = await qaRunOneSyntheticSmmDispatch({ orderId: reservation.orderId, scenario })
  assert(!repeated.claimed && repeated.providerCallMade === false, "A completed claim was rerun")
  const before = await verifyLedger(reservation.orderId)
  assert(before.attempt?.attemptToken === prepared.attemptToken, "Send intent changed")
  if (before.order.status === "UNKNOWN_UPSTREAM") {
    assert(before.attempt.workerState === "REVIEW_REQUIRED", "Unknown worker is not quarantined")
    await settleUnknown(reservation.orderId, "REJECTED", first, second)
  } else {
    assert(before.attempt?.workerState === "DONE", "Completed claim did not finalize")
  }
  const after = await verifyLedger(reservation.orderId)
  if (after.order.status === "PROCESSING") await qaFinishSmmOrder(userId, reservation.orderId, "COMPLETED", 0)
  const end = await verifyLedger(reservation.orderId)
  assert(end.ops.filter(x => x.kind === "CAPTURE" || x.kind === "RELEASE").length === 1,
    "One order created duplicate or missing wallet decision")
  return { scenario, orderId: reservation.orderId, status: end.order.status, supplierCalls: 0 }
}
async function crashAndQuarantine(userId: string, serviceId: string, first: string, second: string) {
  const reservation = await qaReserveSmmOrder({
    userId, serviceId, quantity: 100,
    targetLink: "https://example.com/smm-p27-crash-only",
    clientIdempotencyKey: `p27-crash-${randomUUID().replaceAll("-", "")}`,
  })
  await qaPrepareSmmDispatch(userId, reservation.orderId)
  await mustReject(() => qaRunOneSyntheticSmmDispatch({
    orderId: reservation.orderId, scenario: "ACCEPTED", qaCrashAfterClaim: true,
  }), "crash after durable claim")
  const stored = await SmmDispatchAttempt.findOne({ orderId: reservation.orderId }).lean()
  assert(stored?.workerState === "CLAIMED" && stored.phase === "PREPARED", "Crash did not leave claim durable")
  assert(!(await qaRunOneSyntheticSmmDispatch({
    orderId: reservation.orderId, scenario: "ACCEPTED",
  })).claimed, "Crash caused duplicate synthetic dispatch")
  await mustReject(() => qaQuarantineStaleSmmWorkerClaim(reservation.orderId), "fresh claim cannot quarantine")
  // Only this opt-in staging smoke can age its own synthetic crash fixture.
  const agedAt = new Date(Date.now() - SMM_QA_WORKER_STALE_MS - 1000)
  const aged = await SmmDispatchAttempt.updateOne({ _id: stored._id, workerState: "CLAIMED",
    phase: "PREPARED", workerClaimToken: stored.workerClaimToken }, { $set: { workerClaimedAt: agedAt } })
  assert(aged.modifiedCount === 1, "Staging crash fixture was not aged")
  const quarantined = await qaQuarantineStaleSmmWorkerClaim(reservation.orderId)
  assert(quarantined.requiresTwoAdminReview && !quarantined.retried, "Stale worker was resubmitted")
  await mustReject(() => qaQuarantineStaleSmmWorkerClaim(reservation.orderId), "quarantine cannot repeat")
  assert(!(await qaRunOneSyntheticSmmDispatch({ orderId: reservation.orderId,
    scenario: "ACCEPTED" })).claimed, "Quarantined claim was replayed")
  await verifyLedger(reservation.orderId)
  await settleUnknown(reservation.orderId, "REJECTED", first, second)
  const after = await verifyLedger(reservation.orderId)
  assert(after.order.status === "REJECTED" && after.attempt?.workerState === "DONE", "Crash was not reviewed")
  return { scenario: "CRASH_AFTER_CLAIM", orderId: reservation.orderId, status: after.order.status, supplierCalls: 0 }
}
async function main() {
  if (process.argv[2] !== "--execute" ||
      process.env.SMM_P27_WORKER_ACK !== "STAGING_P27_WRITES_ARE_OK" ||
      process.env.SMM_P27_CRASH_PROBE_ACK !== "STAGING_P27_CRASH_IS_OK") {
    console.log("P27 staging smoke locked; no database opened. Explicit flags and --execute required.")
    return
  }
  const [userId, serviceId, first, second, ...extra] = process.argv.slice(3)
  assert(extra.length === 0 && [userId, serviceId, first, second].every(x => /^[a-f\d]{24}$/i.test(x ?? "")),
    "Provide USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID")
  assert(first.toLowerCase() !== second.toLowerCase(), "Review requires two distinct admin users")
  await assertSmmQaWorkerGate()
  await assertDispatchQaGate()
  const results = []
  for (const scenario of ["ACCEPTED", "REJECTED_BEFORE_SEND", "TIMEOUT", "PANEL_ERROR", "MALFORMED"] as const) {
    results.push(await oneScenario(userId, serviceId, first, second, scenario))
  }
  results.push(await crashAndQuarantine(userId, serviceId, first, second))
  console.log(JSON.stringify({ stagingOnly: true, providerCallsMade: 0, allPassed: true, results }, null, 2))
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "P27 staging worker smoke failed")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })

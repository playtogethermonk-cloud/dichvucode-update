/**
 * P36: REAL isolated staging replica-set probe for UNKNOWN dual-review races.
 * This script intentionally WRITES QA wallets, orders and journals in the named
 * staging database; records are retained as audit evidence. No NCC HTTP.
 *
 * NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false \
 * SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging MONGODB_URI=... \
 * SMM_P36_RACE_ACK=STAGING_P36_RACE_WRITES_ARE_OK \
 * SMM_P36_SETTLEMENT_ROLLBACK_ACK=STAGING_P36_SETTLEMENT_ROLLBACK_IS_OK \
 * npm run smm:smoke:review-race:staging -- --execute USER_ID SERVICE_ID PROPOSER_ID APPROVER_B_ID APPROVER_C_ID
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { qaReserveSmmOrder } from "../src/services/smm/staging-finance.service"
import { assertDispatchQaGate, qaPrepareSmmDispatch } from "../src/services/smm/dispatch-qa.service"
import { qaApplySyntheticSmmAddReply } from "../src/services/smm/mock-add-qa.service"
import { qaApproveUnknownSmmResolution, qaProposeUnknownSmmResolution } from "../src/services/smm/unknown-review-qa.service"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmDispatchAttempt } from "../src/models/smm-dispatch-attempt.model"
import { SmmDispatchReview } from "../src/models/smm-dispatch-review.model"
import { User } from "../src/models/user.model"
import { LogBalance } from "../src/models/log.model"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit"

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
function same<T>(actual: T, expected: T, label: string) {
  check(JSON.stringify(actual) === JSON.stringify(expected), `${label}: unexpected mutation`)
}
function isExpectedCompetingApprovalError(reason: unknown): boolean {
  const e = reason as { code?: number; message?: string; hasErrorLabel?: (label: string) => boolean }
  return e?.code === 112 || e?.code === 251 || e?.hasErrorLabel?.("TransientTransactionError") === true ||
    /Đã có người duyệt khác|write.?conflict|NoSuchTransaction|transaction aborted/i.test(e?.message ?? "")
}

async function walletSnapshot(userId: string, orderId: string) {
  const user = await User.findById(userId).select("money reservedMoney balanceReservations").lean()
  check(user, "QA user wallet missing")
  const reservation = (user.balanceReservations as Record<string, { amount: number; status: string }> | undefined)?.[orderId]
  check(reservation, "QA order reservation missing")
  return { money: user.money, reservedMoney: user.reservedMoney,
    reservation: { amount: reservation.amount, status: reservation.status } }
}

async function verifyCompleteLedger(orderId: string, userId: string) {
  const [order, ops, attempt, review, wallet] = await Promise.all([
    SmmOrder.findById(orderId).lean(),
    SmmWalletOperation.find({ orderId }).lean(),
    SmmDispatchAttempt.findOne({ orderId }).lean(),
    SmmDispatchReview.findOne({ orderId }).lean(),
    walletSnapshot(userId, orderId),
  ])
  check(order && order.qaSandbox && String(order.userId) === userId.toLowerCase(), "QA order owner mismatch")
  check(attempt && review && !attempt.supplierRequestSent, "QA intent/review missing or supplier sent")
  const errors = auditSmmQaLedger(order, ops, wallet.reservation, attempt, review)
  check(errors.length === 0, `P36 journal audit failed: ${errors.join(",")}`)
  return { order, ops, attempt, review, wallet }
}

async function runScenario(userId: string, serviceId: string, proposerId: string,
  approverB: string, approverC: string, decision: "ACCEPTED" | "REJECTED") {
  const uid = randomUUID().replaceAll("-", "").toUpperCase()
  const reserve = await qaReserveSmmOrder({ userId, serviceId,
    targetLink: "https://example.com/p36-staging-fixture", quantity: 100,
    clientIdempotencyKey: `p36-${uid.toLowerCase()}` })
  const prepared = await qaPrepareSmmDispatch(userId, reserve.orderId)
  const synthetic = await qaApplySyntheticSmmAddReply({ userId, orderId: reserve.orderId,
    attemptToken: prepared.attemptToken, scenario: "TIMEOUT" })
  check(synthetic.classification === "UNKNOWN" && !synthetic.providerCallMade,
    "P36 fixture must never contact supplier")
  const proposal = { orderId: reserve.orderId, adminId: proposerId, decision,
    evidenceRef: `QA-P36_${uid}` }
  await qaProposeUnknownSmmResolution(proposal)
  const prior = await verifyCompleteLedger(reserve.orderId, userId)
  check(prior.order.status === "UNKNOWN_UPSTREAM" && prior.review.state === "PENDING" &&
    prior.wallet.reservation.status === "reserved", "Fixture not awaiting review")
  const logKey = `SMM QA DUAL-REVIEW CAPTURE ${reserve.orderId}`
  const beforeLogCount = await LogBalance.countDocuments({ userId, content: logKey })
  // The exception fires AFTER wallet update, CAPTURE/RELEASE journal insert,
  // order state, send-intent and review writes. All MUST roll back together.
  let rolledBack = false
  try {
    await qaApproveUnknownSmmResolution({ ...proposal, adminId: approverB,
      qaAbortAfterSettlementWrites: true })
  } catch (error) {
    rolledBack = error instanceof Error && error.message.includes("P36_FORCED_ROLLBACK_AFTER_SETTLEMENT_WRITES")
  }
  check(rolledBack, "P36 synthetic settlement rollback did not execute")
  const aborted = await verifyCompleteLedger(reserve.orderId, userId)
  same(aborted.wallet, prior.wallet, "rollback wallet and reservation")
  same(aborted.ops.map(r => [r.kind, r.amountVnd, r.status, r.businessKey]).sort(),
    prior.ops.map(r => [r.kind, r.amountVnd, r.status, r.businessKey]).sort(), "rollback ledger")
  check(aborted.order.status === "UNKNOWN_UPSTREAM" && aborted.order.chargedVnd === 0 &&
    aborted.attempt.phase === "UNKNOWN" && aborted.review.state === "PENDING" &&
    aborted.review.approvedBy == null &&
    await LogBalance.countDocuments({ userId, content: logKey }) === beforeLogCount,
    "A settlement write survived P36 forced transaction rollback")

  // Two DIFFERENT eligible admins now compete. There must be ONE winner;
  // the loser must not settle again or become the authorized approver.
  const outcomes = await Promise.allSettled([
    qaApproveUnknownSmmResolution({ ...proposal, adminId: approverB }),
    qaApproveUnknownSmmResolution({ ...proposal, adminId: approverC }),
  ])
  check(outcomes.filter(result => result.status === "fulfilled").length === 1,
    "Two competing approvers did not select exactly one winner")
  check(outcomes.every(result => result.status === "fulfilled" ||
    isExpectedCompetingApprovalError(result.reason)), "Unexpected competing approval failure")
  const winnerId = outcomes[0].status === "fulfilled" ? approverB : approverC
  const loserId = winnerId === approverB ? approverC : approverB
  const final = await verifyCompleteLedger(reserve.orderId, userId)
  check(final.review.state === "APPROVED" && String(final.review.approvedBy) === winnerId.toLowerCase(),
    "Review approvedBy is not unique race winner")
  check(final.ops.filter(row => row.kind === "RESERVE").length === 1 &&
    final.ops.filter(row => row.kind === (decision === "ACCEPTED" ? "CAPTURE" : "RELEASE")).length === 1 &&
    final.ops.length === 2, "Two concurrent approvals wrote duplicate finance entries")
  check(final.wallet.money === prior.wallet.money - (decision === "ACCEPTED" ? reserve.reservedVnd : 0) &&
    final.wallet.reservedMoney === prior.wallet.reservedMoney - reserve.reservedVnd &&
    final.wallet.reservation.status === (decision === "ACCEPTED" ? "consumed" : "released"),
    "Winner did not settle wallet exactly once")
  check(await LogBalance.countDocuments({ userId, content: logKey }) ===
    beforeLogCount + (decision === "ACCEPTED" ? 1 : 0), "Capture log count mismatch")
  const replay = await qaApproveUnknownSmmResolution({ ...proposal, adminId: winnerId })
  check(replay.idempotent && replay.state === "APPROVED", "Winning approver retry not idempotent")
  let loserRejected = false
  try { await qaApproveUnknownSmmResolution({ ...proposal, adminId: loserId }) }
  catch { loserRejected = true }
  check(loserRejected, "Losing administrator was allowed to approve already-settled order")
  return { decision, orderId: reserve.orderId, rollbackComplete: true,
    competingApproversExactlyOneWinner: true, ledgerAudited: true, supplierCalls: 0 }
}

async function main() {
  // Both explicit acknowledgements and --execute BEFORE DB connection.
  if (process.argv[2] !== "--execute" ||
      process.env.SMM_P36_RACE_ACK !== "STAGING_P36_RACE_WRITES_ARE_OK" ||
      process.env.SMM_P36_SETTLEMENT_ROLLBACK_ACK !== "STAGING_P36_SETTLEMENT_ROLLBACK_IS_OK") {
    console.log("P36 staging smoke locked; no MongoDB connection made.")
    return
  }
  check(process.env.NODE_ENV === "development" && process.env.SMM_MODE === "mock" &&
    process.env.SMM_CHECKOUT_ENABLED === "false" &&
    process.env.SMM_FINANCE_QA_ENABLED === "STAGING_ONLY_I_ACCEPT" &&
    process.env.SMM_DISPATCH_QA_ENABLED === "STAGING_ONLY_I_ACCEPT" &&
    process.env.SMM_UNKNOWN_REVIEW_QA_ENABLED === "STAGING_ONLY_I_ACCEPT",
    "P36 requires isolated mock staging flags with checkout disabled")
  const [userId, serviceId, proposerId, approverB, approverC, ...extra] = process.argv.slice(3)
  check(extra.length === 0 && [userId, serviceId, proposerId, approverB, approverC]
    .every(value => /^[a-f\d]{24}$/i.test(value ?? "")), "Five staging fixture MongoDB IDs are required")
  check(new Set([proposerId, approverB, approverC].map(value => value.toLowerCase())).size === 3,
    "P36 requires three different VNHOST staging administrators")
  await assertDispatchQaGate()
  const tests = [
    await runScenario(userId, serviceId, proposerId, approverB, approverC, "ACCEPTED"),
    await runScenario(userId, serviceId, proposerId, approverB, approverC, "REJECTED"),
  ]
  console.log(JSON.stringify({ qaOnly: true, providerCallsMade: 0, tests, passed: tests.length === 2 }, null, 2))
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "P36 staging probe failed")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })

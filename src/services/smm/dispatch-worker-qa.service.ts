/**
 * P27 one-shot synthetic worker. Runs ONLY from a local acknowledged staging CLI.
 * This file intentionally does not import provider-client, http, or any scheduler.
 * A claimed intent is NEVER retried after a crash; only manual UNKNOWN review.
 */
import { randomUUID } from "node:crypto"
import mongoose, { Types } from "mongoose"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmDispatchAttempt } from "@/models/smm-dispatch-attempt.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { User } from "@/models/user.model"
import { assertDispatchQaGate } from "./dispatch-qa.service"
import { qaApplySyntheticSmmAddReply } from "./mock-add-qa.service"
import { smmQaWorkerAllowed, smmQaWorkerMayClaim, smmQaWorkerMayRecover, SMM_QA_WORKER_STALE_MS } from "@/lib/smm/dispatch-worker-qa"
import type { SmmMockAddScenario } from "@/lib/smm/upstream-add-protocol"
import { smmQaWorkerRecoveryAssessment } from "@/lib/smm/worker-recovery-evidence"

function oid(value: string): Types.ObjectId {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new Error("ID MongoDB không hợp lệ")
  return new Types.ObjectId(value)
}

export async function assertSmmQaWorkerGate(): Promise<void> {
  if (process.env.SMM_DISPATCH_WORKER_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      process.env.SMM_P27_WORKER_ACK !== "STAGING_P27_WRITES_ARE_OK") {
    throw new Error("P27 worker QA chưa được xác nhận")
  }
  await assertDispatchQaGate()
  if (!smmQaWorkerAllowed({
    nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    dispatchFlag: process.env.SMM_DISPATCH_QA_ENABLED,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: mongoose.connection.db?.databaseName,
    workerFlag: process.env.SMM_DISPATCH_WORKER_QA_ENABLED,
    workerAck: process.env.SMM_P27_WORKER_ACK,
  })) throw new Error("Worker chỉ chạy trên MongoDB staging tách biệt")
}

/** Atomically claim exactly once BEFORE any synthetic result is computed. */
export async function qaClaimOnePreparedSmmDispatch(orderRaw: string) {
  await assertSmmQaWorkerGate()
  const orderId = oid(orderRaw)
  const order = await SmmOrder.findOne({ _id: orderId, qaSandbox: true }).lean()
  const attempt = await SmmDispatchAttempt.findOne({ orderId, supplierRequestSent: false }).lean()
  if (!order || !attempt || !smmQaWorkerMayClaim({
    qaSandbox: order.qaSandbox, orderStatus: order.status, attemptPhase: attempt.phase,
    workerState: attempt.workerState, supplierRequestSent: attempt.supplierRequestSent,
    hasUpstreamId: Boolean(order.upstreamOrderId), pollPausedForReview: Boolean(order.pollPausedForReview),
  })) return { claimed: false as const, orderId: String(orderId), reason: "NOT_ELIGIBLE_OR_ALREADY_CLAIMED" as const }
  // Recheck immutable financial evidence before a one-shot claim.
  if (!Number.isSafeInteger(order.reservedVnd) || order.reservedVnd <= 0 ||
      order.chargedVnd !== 0 || order.refundedVnd !== 0 ||
      String(order.userId) !== String(attempt.userId) ||
      String(order.providerId) !== String(attempt.providerId)) {
    throw new Error("Send-intent QA không khớp đơn hoặc khoản giữ")
  }
  const reserved = await SmmWalletOperation.exists({
    orderId, userId: order.userId, businessKey: `smm:${orderId}:RESERVE`,
    kind: "RESERVE", status: "APPLIED", amountVnd: order.reservedVnd,
  })
  const path = `balanceReservations.${orderId}`
  const wallet = await User.exists({ _id: order.userId,
    [`${path}.status`]: "reserved", [`${path}.amount`]: order.reservedVnd })
  if (!reserved || !wallet) throw new Error("Thiếu chứng cứ giữ tiền trước khi worker claim")
  const workerClaimToken = randomUUID()
  const claimed = await SmmDispatchAttempt.findOneAndUpdate({
    _id: attempt._id, orderId, phase: "PREPARED", workerState: "PENDING", supplierRequestSent: false,
  }, { $set: { workerState: "CLAIMED", workerClaimToken, workerClaimedAt: new Date() } }, { new: true })
  if (!claimed) return { claimed: false as const, orderId: String(orderId), reason: "LOST_CLAIM_RACE" as const }
  return { claimed: true as const, orderId: String(orderId), userId: String(claimed.userId),
    attemptToken: claimed.attemptToken, workerClaimToken }
}

/** No network, no supplier secret; after claim even a synthetic crash is NOT re-run. */
export async function qaRunOneSyntheticSmmDispatch(input: {
  orderId: string
  scenario: SmmMockAddScenario
  /** Only for the staging crash smoke. Claim persists without settlement. */
  qaCrashAfterClaim?: boolean
}) {
  await assertSmmQaWorkerGate()
  if (!["ACCEPTED", "PANEL_ERROR", "MALFORMED", "TIMEOUT", "REJECTED_BEFORE_SEND"].includes(input.scenario)) {
    throw new Error("Kịch bản worker QA không hợp lệ")
  }
  if (input.qaCrashAfterClaim && process.env.SMM_P27_CRASH_PROBE_ACK !== "STAGING_P27_CRASH_IS_OK") {
    throw new Error("P27 crash probe chưa được xác nhận")
  }
  const claim = await qaClaimOnePreparedSmmDispatch(input.orderId)
  if (!claim.claimed) return { ...claim, simulated: true as const, providerCallMade: false as const }
  if (input.qaCrashAfterClaim) throw new Error("P27_FORCED_CRASH_AFTER_DURABLE_CLAIM")
  const result = await qaApplySyntheticSmmAddReply({
    userId: claim.userId, orderId: claim.orderId, attemptToken: claim.attemptToken,
    workerClaimToken: claim.workerClaimToken, scenario: input.scenario,
  })
  return { ...result, claimed: true as const }
}

/**
 * A stale claim may have reached an external provider in a future adapter.
 * Fail CLOSED: preserve held money, convert to UNKNOWN, request two-admin review.
 * NEVER set PENDING or try submission again.
 */
export async function qaQuarantineStaleSmmWorkerClaim(orderRaw: string) {
  await assertSmmQaWorkerGate()
  const orderId = oid(orderRaw)
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(async () => {
      const order = await SmmOrder.findOne({ _id: orderId, qaSandbox: true }).session(session)
      const attempt = await SmmDispatchAttempt.findOne({ orderId, supplierRequestSent: false }).session(session)
      if (!order || !attempt || !smmQaWorkerMayRecover({
        workerState: attempt.workerState, attemptPhase: attempt.phase,
        orderStatus: order.status, claimedAt: attempt.workerClaimedAt,
        now: new Date(),
      })) throw new Error(`Worker chưa đủ ${SMM_QA_WORKER_STALE_MS / 1000} giây hoặc đã xử lý`)
      if (!order.pollPausedForReview || order.upstreamOrderId || order.chargedVnd !== 0 ||
          order.refundedVnd !== 0 || order.reservedVnd <= 0 || !Number.isSafeInteger(order.reservedVnd)) {
        throw new Error("Đơn không nhất quán; cần điều tra thủ công")
      }
      // P34: verify ALL immutable send-intent, ledger and wallet evidence in the
      // SAME snapshot transaction as quarantine. Mere existence of one RESERVE
      // is insufficient: foreign/duplicate/terminal rows must stop the action.
      // Read ALL kinds, not only known terminal types. A stray/unknown journal
      // row must never be hidden from the recovery evidence fence.
      const operations = await SmmWalletOperation.find({ orderId })
        .session(session).limit(9).lean()
      const reserveRows = operations.filter(r => r.kind === "RESERVE")
      const settlementRows = operations.filter(r => r.kind !== "RESERVE")
      const path = `balanceReservations.${orderId}`
      const wallet = await User.exists({ _id: order.userId,
        [`${path}.status`]: "reserved", [`${path}.amount`]: order.reservedVnd,
        reservedMoney: { $gte: order.reservedVnd },
      }).session(session)
      const now = new Date()
      const assessment = smmQaWorkerRecoveryAssessment({
        now, orderId: String(orderId), userId: String(order.userId),
        providerId: String(order.providerId), attemptOrderId: String(attempt.orderId),
        attemptUserId: String(attempt.userId), attemptProviderId: String(attempt.providerId),
        attemptToken: attempt.attemptToken, attemptPhase: attempt.phase,
        workerState: attempt.workerState, workerClaimToken: attempt.workerClaimToken,
        workerClaimedAt: attempt.workerClaimedAt, workerFinalizedAt: attempt.workerFinalizedAt,
        resultRecordedAt: attempt.resultRecordedAt, supplierRequestSent: attempt.supplierRequestSent,
        orderStatus: order.status, qaSandbox: order.qaSandbox,
        hasUpstreamId: Boolean(order.upstreamOrderId),
        pollPausedForReview: Boolean(order.pollPausedForReview),
        nextProviderPollAt: order.nextProviderPollAt,
        reservedVnd: order.reservedVnd, chargedVnd: order.chargedVnd,
        refundedVnd: order.refundedVnd, walletReservationMatches: Boolean(wallet),
        reserveRows: reserveRows.map(r => ({ orderId: String(r.orderId),
          userId: String(r.userId), businessKey: r.businessKey,
          kind: r.kind, status: r.status, amountVnd: r.amountVnd })),
        settlementRows: settlementRows.map(r => ({ orderId: String(r.orderId),
          userId: String(r.userId), businessKey: r.businessKey,
          kind: r.kind, status: r.status, amountVnd: r.amountVnd })),
      })
      if (assessment !== "READY_TO_QUARANTINE") {
        throw new Error(`P34: chứng cứ worker/tiền không cho phép cách ly (${assessment})`)
      }
      const claimToken = attempt.workerClaimToken
      if (!claimToken) throw new Error("Thiếu dấu claim; cần điều tra thủ công")
      // Optimistic match against an active worker finalization, within the same transaction.
      const changed = await SmmDispatchAttempt.updateOne({
        _id: attempt._id, orderId, phase: "PREPARED", workerState: "CLAIMED",
        workerClaimToken: claimToken, workerClaimedAt: attempt.workerClaimedAt,
        supplierRequestSent: false, resultRecordedAt: null, workerFinalizedAt: null,
      }, { $set: { phase: "UNKNOWN", workerState: "REVIEW_REQUIRED",
        resultRecordedAt: now, workerFinalizedAt: now } }, { session })
      if (changed.modifiedCount !== 1) throw new Error("Worker đã thay đổi; không xử lý trùng")
      order.status = "UNKNOWN_UPSTREAM"
      order.pollPausedForReview = true
      order.nextProviderPollAt = null
      await order.save({ session })
      return { orderId: String(orderId), status: "UNKNOWN_UPSTREAM" as const,
        phase: "UNKNOWN" as const, requiresTwoAdminReview: true as const,
        retried: false as const, providerCallMade: false as const }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (!result) throw new Error("Không có kết quả cách ly worker")
    return result
  } finally { await session.endSession() }
}

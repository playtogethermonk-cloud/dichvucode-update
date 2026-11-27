/**
 * INTERNAL STAGING QA ONLY. No tRPC / HTTP imports this module.
 * Two separate VNHOST administrators must acknowledge the same synthetic
 * QA evidence to settle an UNKNOWN sandbox order. No supplier I/O.
 */
import { createHash } from "node:crypto"
import mongoose, { Types, type ClientSession } from "mongoose"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmDispatchAttempt } from "@/models/smm-dispatch-attempt.model"
import { SmmDispatchReview } from "@/models/smm-dispatch-review.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { User } from "@/models/user.model"
import { LogBalance } from "@/models/log.model"
import { assertDispatchQaGate } from "./dispatch-qa.service"
import { smmDispatchQaAllowed } from "@/lib/smm/dispatch-qa"
import { smmUnknownHeldLedgerIntact, smmUnknownApprovedLedgerIntact } from "@/lib/smm/unknown-review-ledger-fence"
import { smmQaUnknownReviewMissingIndex } from "@/lib/smm/unknown-review-index-fence"
import {
  smmUnknownReviewQaAllowed, smmValidateUnknownReviewEvidence,
  smmCanReviewUnknown, smmCanApproveUnknownReview,
  smmUnknownSettlementEvidenceIntact, smmUnknownPriorSettlementIntact,
  type SmmQaReviewDecision,
} from "@/lib/smm/unknown-review-qa"

function oid(raw: string): Types.ObjectId {
  if (!/^[a-f\d]{24}$/i.test(raw)) throw new Error("MongoDB ID không hợp lệ")
  return new Types.ObjectId(raw)
}

function assertSafeWallet(money: number, reservedMoney: number): void {
  if (!Number.isSafeInteger(money) || !Number.isSafeInteger(reservedMoney) ||
      money < 0 || reservedMoney < 0 || reservedMoney > money) {
    throw new Error("Sổ ví không hợp lệ; rollback")
  }
}

async function assertUnknownReviewQaGate(): Promise<void> {
  if (process.env.SMM_UNKNOWN_REVIEW_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT") {
    throw new Error("Duyệt UNKNOWN QA đang tắt")
  }
  await assertDispatchQaGate()
  const db = mongoose.connection.db
  if (!db || !smmUnknownReviewQaAllowed({
    dispatchAllowed: smmDispatchQaAllowed({
      nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
      financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
      checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
      stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
      connectedDbName: db?.databaseName,
      dispatchFlag: process.env.SMM_DISPATCH_QA_ENABLED,
    }),
    reviewFlag: process.env.SMM_UNKNOWN_REVIEW_QA_ENABLED,
  })) throw new Error("Cấu hình đối soát QA không hợp lệ")
  // P36: require real, non-partial unique indexes before ANY approval writes.
  // A missing/partial index would permit concurrent reviewers or duplicate
  // ledger keys on an incorrectly provisioned staging replica set.
  // This preflight is read-only and must not auto-create indexes.
  const [reviews, attempts, walletOperations] = await Promise.all([
    db.collection("smm_dispatch_reviews").listIndexes().toArray(),
    db.collection("smm_dispatch_attempts").listIndexes().toArray(),
    db.collection("smm_wallet_operations").listIndexes().toArray(),
  ])
  const missing = smmQaUnknownReviewMissingIndex({ reviews, attempts, walletOperations })
  if (missing) throw new Error(`Thiếu unique index QA two-admin: ${missing}`)
}

async function transaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  await assertUnknownReviewQaGate()
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(() => fn(session), {
      readConcern: { level: "snapshot" }, writeConcern: { w: "majority" },
    })
    if (result === undefined) throw new Error("Transaction QA không xác định kết quả")
    return result
  } finally { await session.endSession() }
}

async function requireAdmin(adminId: Types.ObjectId, session: ClientSession): Promise<void> {
  const admin = await User.findOne({ _id: adminId, admin: 1, banned: 0 }).session(session).select("_id")
  if (!admin) throw new Error("Người duyệt không có quyền quản trị VNHOST")
}

async function requireUnknown(orderId: Types.ObjectId, session: ClientSession) {
  const order = await SmmOrder.findOne({ _id: orderId, qaSandbox: true }).session(session)
  if (!order) throw new Error("Không tìm thấy đơn QA")
  const attempt = await SmmDispatchAttempt.findOne({ orderId }).session(session)
  if (!attempt || !smmCanReviewUnknown({
    status: order.status, qaSandbox: order.qaSandbox,
    attemptPhase: attempt.phase, supplierRequestSent: attempt.supplierRequestSent,
    reservedVnd: order.reservedVnd, chargedVnd: order.chargedVnd,
    refundedVnd: order.refundedVnd, hasUpstreamId: Boolean(order.upstreamOrderId),
  })) throw new Error("Đơn không ở trạng thái UNKNOWN sandbox cần đối soát")
  // Read settlement evidence in the SAME snapshot as the wallet and the order.
  // Even a single prior CAPTURE/RELEASE/REFUND blocks a new settlement.
  const existingSettlementRows = await SmmWalletOperation.countDocuments({
    orderId, kind: { $in: ["CAPTURE", "RELEASE", "REFUND"] },
  }).session(session)
  if (!smmUnknownSettlementEvidenceIntact({
    orderId: String(orderId), userId: String(order.userId), providerId: String(order.providerId),
    attemptOrderId: String(attempt.orderId), attemptUserId: String(attempt.userId),
    attemptProviderId: String(attempt.providerId), attemptToken: attempt.attemptToken,
    attemptPhase: attempt.phase, workerState: attempt.workerState,
    supplierRequestSent: attempt.supplierRequestSent,
    resultRecordedAt: attempt.resultRecordedAt, workerFinalizedAt: attempt.workerFinalizedAt,
    workerClaimToken: attempt.workerClaimToken, workerClaimedAt: attempt.workerClaimedAt,
    pollPausedForReview: Boolean(order.pollPausedForReview),
    nextProviderPollAt: order.nextProviderPollAt, existingSettlementRows,
  })) throw new Error("Send-intent, trạng thái worker hoặc sổ quyết toán UNKNOWN QA sai lệch")
  const reserve = await SmmWalletOperation.findOne({
    businessKey: `smm:${orderId}:RESERVE`, orderId, userId: order.userId,
    kind: "RESERVE", amountVnd: order.reservedVnd, status: "APPLIED",
  }).session(session)
  if (!reserve) throw new Error("Thiếu nhật ký giữ tiền QA")
  // P35: read the COMPLETE journal for this order; findOne RESERVE alone
  // cannot detect duplicate RESERVE or an unexpected ledger kind/status.
  // A fourth row is automatically invalid; never silently truncate to a pass.
  const ledgerRows = await SmmWalletOperation.find({ orderId }).session(session).limit(4).lean()
  const path = `balanceReservations.${String(orderId)}`
  const wallet = await User.findOne({ _id: order.userId,
    [`${path}.status`]: "reserved", [`${path}.amount`]: order.reservedVnd,
  }).session(session).select("money reservedMoney")
  if (!wallet) throw new Error("Không tìm thấy tiền giữ cho đơn UNKNOWN")
  assertSafeWallet(wallet.money, wallet.reservedMoney)
  if (wallet.reservedMoney < order.reservedVnd) {
    throw new Error("Tổng tiền đang giữ nhỏ hơn khoản giữ của đơn UNKNOWN")
  }
  if (!smmUnknownHeldLedgerIntact({
    orderId: String(orderId), userId: String(order.userId),
    reservedVnd: order.reservedVnd, chargedVnd: order.chargedVnd,
    refundedVnd: order.refundedVnd, walletReservationMatches: Boolean(wallet),
    walletMoney: wallet.money, walletReservedMoney: wallet.reservedMoney,
    ledgerRows: ledgerRows.map(row => ({
      orderId: String(row.orderId), userId: String(row.userId),
      businessKey: row.businessKey, kind: row.kind,
      status: row.status, amountVnd: row.amountVnd,
    })),
  })) throw new Error("Sổ RESERVE QA trùng, sai chủ hoặc có bút toán bất thường")
  return { order, attempt }
}

export interface QaUnknownReviewInput {
  adminId: string
  orderId: string
  decision: SmmQaReviewDecision
  evidenceRef: string
  /** P36: synthetic rollback probe, internal staging script only. */
  qaAbortAfterSettlementWrites?: boolean
}

/** First admin creates an immutable proposal; a duplicate returns the same result. */
export async function qaProposeUnknownSmmResolution(input: QaUnknownReviewInput) {
  smmValidateUnknownReviewEvidence(input.decision, input.evidenceRef)
  const adminId = oid(input.adminId)
  const orderId = oid(input.orderId)
  return transaction(async session => {
    await requireAdmin(adminId, session)
    const { attempt } = await requireUnknown(orderId, session)
    const digest = createHash("sha256").update(`${orderId}:${attempt.attemptToken}:${input.decision}:${input.evidenceRef}`).digest("hex")
    const existing = await SmmDispatchReview.findOne({ orderId }).session(session)
    if (existing) {
      if (existing.proposedBy.equals(adminId) && existing.attemptToken === attempt.attemptToken &&
          existing.decision === input.decision && existing.evidenceDigest === digest && existing.state === "PENDING") {
        return { orderId: String(orderId), state: "PENDING" as const, idempotent: true, evidenceDigest: digest }
      }
      throw new Error("Đơn đã có đề xuất đối soát; không thể thay bằng chứng hoặc quyết định")
    }
    await SmmDispatchReview.create([{
      orderId, attemptToken: attempt.attemptToken, proposedBy: adminId,
      decision: input.decision, evidenceRef: input.evidenceRef,
      evidenceDigest: digest, state: "PENDING",
    }], { session })
    return { orderId: String(orderId), state: "PENDING" as const, idempotent: false, evidenceDigest: digest }
  })
}

/**
 * Second distinct admin confirms EXACTLY the same QA evidence and settles the
 * held amount in the same MongoDB transaction as approval + order/intent state.
 * Never retries the original submission to the supplier.
 */
export async function qaApproveUnknownSmmResolution(input: QaUnknownReviewInput) {
  smmValidateUnknownReviewEvidence(input.decision, input.evidenceRef)
  // Even if called directly, fault injection is unusable without a separate
  // P36 staging acknowledgement. The transaction gate is checked again below.
  if (input.qaAbortAfterSettlementWrites &&
      (process.env.NODE_ENV !== "development" ||
       process.env.SMM_P36_SETTLEMENT_ROLLBACK_ACK !== "STAGING_P36_SETTLEMENT_ROLLBACK_IS_OK")) {
    throw new Error("P36 rollback probe chưa được xác nhận")
  }
  const adminId = oid(input.adminId)
  const orderId = oid(input.orderId)
  return transaction(async session => {
    await requireAdmin(adminId, session)
    const review = await SmmDispatchReview.findOne({ orderId }).session(session)
    if (!review) throw new Error("Chưa có đề xuất đối soát")
    if (review.proposedBy.equals(adminId)) throw new Error("Người đề xuất không thể tự phê duyệt")
    const digest = createHash("sha256").update(`${orderId}:${review.attemptToken}:${input.decision}:${input.evidenceRef}`).digest("hex")
    if (review.decision !== input.decision || review.evidenceRef !== input.evidenceRef ||
        review.evidenceDigest !== digest) throw new Error("Bằng chứng hoặc quyết định không khớp đề xuất")
    if (review.state === "APPROVED") {
      if (!review.approvedBy?.equals(adminId)) throw new Error("Đã có người duyệt khác quyết toán")
      const order = await SmmOrder.findOne({ _id: orderId, qaSandbox: true }).session(session)
      const expected = input.decision === "ACCEPTED" ? "PROCESSING" : "REJECTED"
      // After acceptance, sandbox QA may have completed/partially settled the order.
      // Repeating approval must never re-run wallet writes or reject a valid later state.
      const settledLater = input.decision === "ACCEPTED" && order &&
        ["COMPLETED", "PARTIAL", "CANCELED"].includes(order.status) &&
        order.chargedVnd === order.reservedVnd
      if (!order || (order.status !== expected && !settledLater)) {
        throw new Error("Trạng thái đơn không khớp bản duyệt")
      }
      const attempt = await SmmDispatchAttempt.findOne({ orderId }).session(session)
      // An already approved review may be replayed only against the SAME immutable intent.
      if (!attempt || review.attemptToken !== attempt.attemptToken) {
        throw new Error("Bản duyệt và send-intent không còn khớp")
      }
      const kind = input.decision === "ACCEPTED" ? "CAPTURE" : "RELEASE"
      const journal = await SmmWalletOperation.findOne({ orderId, kind }).session(session)
      // Exactly one terminal debit/release is allowed; a later REFUND is a
      // separate lifecycle event and does not make repeat approval unsafe.
      const captureOrReleaseRows = await SmmWalletOperation.countDocuments({
        orderId, kind: { $in: ["CAPTURE", "RELEASE"] },
      }).session(session)
      if (!attempt || !smmUnknownPriorSettlementIntact({
        decision: input.decision,
        orderId: String(orderId), userId: String(order.userId), providerId: String(order.providerId),
        attemptOrderId: String(attempt.orderId), attemptUserId: String(attempt.userId),
        attemptProviderId: String(attempt.providerId), attemptPhase: attempt.phase,
        workerState: attempt.workerState, supplierRequestSent: attempt.supplierRequestSent,
        journalOrderId: journal ? String(journal.orderId) : undefined,
        journalUserId: journal ? String(journal.userId) : undefined,
        journalKey: journal?.businessKey, journalKind: journal?.kind,
        journalStatus: journal?.status, journalAmount: journal?.amountVnd,
        reservedVnd: order.reservedVnd, captureOrReleaseRows,
      })) throw new Error("Quyết toán QA đã duyệt không còn khớp sổ tiền hoặc send-intent")
      // P35: a replay is not a second payment. Verify the WHOLE committed ledger,
      // wallet reservation state and any legitimate later refund before returning.
      const journalRows = await SmmWalletOperation.find({ orderId }).session(session).limit(4).lean()
      const walletPath = `balanceReservations.${String(orderId)}`
      const expectedReservationState = input.decision === "ACCEPTED" ? "consumed" : "released"
      const wallet = await User.findOne({ _id: order.userId,
        [`${walletPath}.status`]: expectedReservationState,
        [`${walletPath}.amount`]: order.reservedVnd,
      }).session(session).select("money reservedMoney")
      if (!wallet || !smmUnknownApprovedLedgerIntact({
        orderId: String(orderId), userId: String(order.userId),
        reservedVnd: order.reservedVnd, chargedVnd: order.chargedVnd,
        refundedVnd: order.refundedVnd, walletReservationMatches: Boolean(wallet),
        walletMoney: wallet.money, walletReservedMoney: wallet.reservedMoney,
        orderStatus: order.status, decision: input.decision,
        ledgerRows: journalRows.map(row => ({ orderId: String(row.orderId),
          userId: String(row.userId), businessKey: row.businessKey,
          kind: row.kind, status: row.status, amountVnd: row.amountVnd })),
      })) throw new Error("Bút toán hoặc trạng thái ví của bản duyệt cũ không hợp lệ")
      return { orderId: String(orderId), state: "APPROVED" as const, status: order.status, idempotent: true }
    }
    if (!smmCanApproveUnknownReview({
      proposerId: String(review.proposedBy), approverId: String(adminId), state: review.state,
      savedDecision: review.decision, confirmedDecision: input.decision,
      savedEvidenceRef: review.evidenceRef, confirmedEvidenceRef: input.evidenceRef,
    })) throw new Error("Không đủ điều kiện duyệt hai người")
    const { order, attempt } = await requireUnknown(orderId, session)
    if (review.attemptToken !== attempt.attemptToken) throw new Error("Send-intent đã thay đổi")
    const amount = order.reservedVnd
    const path = `balanceReservations.${String(orderId)}`
    const accepted = input.decision === "ACCEPTED"
    const updated = await User.findOneAndUpdate({
      _id: order.userId,
      [`${path}.status`]: "reserved", [`${path}.amount`]: amount,
      reservedMoney: { $gte: amount }, ...(accepted ? { money: { $gte: amount } } : {}),
    }, {
      $inc: accepted ? { money: -amount, reservedMoney: -amount } : { reservedMoney: -amount },
      $set: { [`${path}.status`]: accepted ? "consumed" : "released", [`${path}.updatedAt`]: new Date() },
    }, { new: true, session, projection: { money: 1, reservedMoney: 1 } })
    if (!updated) throw new Error("Không thể quyết toán khoản giữ; rollback")
    assertSafeWallet(updated.money, updated.reservedMoney)
    const kind = accepted ? "CAPTURE" : "RELEASE"
    await SmmWalletOperation.create([{
      businessKey: `smm:${orderId}:${kind}`, orderId, userId: order.userId,
      kind, amountVnd: amount, status: "APPLIED",
    }], { session })
    if (accepted) {
      await LogBalance.create([{
        userId: order.userId,
        moneyBefore: updated.money + amount, moneyAfter: updated.money,
        moneyChange: -amount, content: `SMM QA DUAL-REVIEW CAPTURE ${orderId}`,
      }], { session })
      order.chargedVnd = amount
    }
    order.status = accepted ? "PROCESSING" : "REJECTED"
    order.pollPausedForReview = true
    order.nextProviderPollAt = null
    await order.save({ session })
    attempt.phase = input.decision
    attempt.workerState = "DONE"
    attempt.workerFinalizedAt = new Date()
    await attempt.save({ session })
    review.state = "APPROVED"
    review.approvedBy = adminId
    review.resolvedAt = new Date()
    await review.save({ session })
    // P36: abort AFTER updating User, wallet journal, order, intent and review.
    // A real replica set must roll back ALL these writes, not just the ledger.
    if (input.qaAbortAfterSettlementWrites) {
      throw new Error("P36_FORCED_ROLLBACK_AFTER_SETTLEMENT_WRITES")
    }
    return { orderId: String(orderId), state: "APPROVED" as const,
      status: order.status, idempotent: false, supplierRequestSent: false as const }
  })
}

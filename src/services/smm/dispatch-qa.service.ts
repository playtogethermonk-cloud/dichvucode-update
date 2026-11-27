/**
 * STAGING-ONLY SMM dispatch outbox simulator.
 * No public API imports this file. There is deliberately NO NCC request here.
 * The unique send-intent is committed BEFORE any future outbound call may be added.
 */
import { randomUUID } from "node:crypto"
import mongoose, { Types, type ClientSession } from "mongoose"
import { SmmDispatchAttempt } from "@/models/smm-dispatch-attempt.model"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { User } from "@/models/user.model"
import { LogBalance } from "@/models/log.model"
import { smmQaDispatchSettlementEvidenceIntact } from "@/lib/smm/dispatch-settlement-fence"
import { assertStagingGate } from "./staging-finance.service"
import {
  smmDispatchQaAllowed, smmQaCanPrepareDispatch, smmQaDispatchResult,
  type SmmQaDispatchOutcome,
} from "@/lib/smm/dispatch-qa"

function id(raw: string): Types.ObjectId {
  if (!/^[a-f\d]{24}$/i.test(raw)) throw new Error("ID MongoDB không hợp lệ")
  return new Types.ObjectId(raw)
}
function reservationPath(orderId: Types.ObjectId): string {
  return `balanceReservations.${String(orderId)}`
}

function safeBalance(user: { money: number; reservedMoney: number }): void {
  if (!Number.isSafeInteger(user.money) || !Number.isSafeInteger(user.reservedMoney) ||
    user.money < 0 || user.reservedMoney < 0 || user.reservedMoney > user.money) {
    throw new Error("Sổ ví không hợp lệ; rollback")
  }
}

export async function assertDispatchQaGate(): Promise<void> {
  // Fast-fail without touching MongoDB when this isolated QA feature is disabled.
  if (process.env.SMM_DISPATCH_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT") {
    throw new Error("SMM dispatch QA đang tắt")
  }
  // Reuse the finance preflight: separate staging DB, replica set and unique wallet indexes.
  await assertStagingGate()
  if (!smmDispatchQaAllowed({
    nodeEnv: process.env.NODE_ENV,
    smmMode: process.env.SMM_MODE,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: mongoose.connection.db?.databaseName,
    dispatchFlag: process.env.SMM_DISPATCH_QA_ENABLED,
  })) throw new Error("SMM dispatch QA chưa được bật trên staging")
  const db = mongoose.connection.db
  if (!db) throw new Error("MongoDB chưa kết nối")
  let indexes: Array<{ unique?: boolean; key: Record<string, number> }> = []
  try { indexes = await db.collection("smm_dispatch_attempts").listIndexes().toArray() }
  catch (error) {
    if ((error as { codeName?: string }).codeName !== "NamespaceNotFound") throw error
  }
  for (const field of ["orderId", "attemptToken"]) {
    if (!indexes.some(index => index.unique && Object.keys(index.key).length === 1 && index.key[field] === 1)) {
      throw new Error(`Thiếu unique index dispatch QA: ${field}`)
    }
  }
}

async function withQaTransaction<T>(cb: (session: ClientSession) => Promise<T>): Promise<T> {
  // Check AGAIN before opening a money transaction in case settings changed mid-request.
  await assertDispatchQaGate()
  const session = await mongoose.startSession()
  try {
    const value = await session.withTransaction(() => cb(session), {
      readConcern: { level: "snapshot" }, writeConcern: { w: "majority" },
    })
    if (value === undefined) throw new Error("Không xác định được kết quả MongoDB transaction")
    return value
  } finally { await session.endSession() }
}

/**
 * Permanently claim ONE simulated submission per reserved QA order.
 * A repeated caller gets the same token, never a second submission intent.
 */
export async function qaPrepareSmmDispatch(userRaw: string, orderRaw: string) {
  const userId = id(userRaw)
  const orderId = id(orderRaw)
  return withQaTransaction(async session => {
    const order = await SmmOrder.findOne({ _id: orderId, userId, qaSandbox: true }).session(session)
    if (!order) throw new Error("Không tìm thấy đơn sandbox")
    const existing = await SmmDispatchAttempt.findOne({ orderId, userId }).session(session)
    if (existing) {
      return { orderId: String(orderId), attemptToken: existing.attemptToken,
        phase: existing.phase, idempotent: true, supplierRequestSent: false as const }
    }
    if (!smmQaCanPrepareDispatch({ status: order.status, qaSandbox: order.qaSandbox,
      hasUpstreamId: Boolean(order.upstreamOrderId), reservedVnd: order.reservedVnd,
      chargedVnd: order.chargedVnd, refundedVnd: order.refundedVnd })) {
      throw new Error("Chỉ đơn QA RESERVED chưa quyết toán mới được tạo send-intent")
    }
    const reserve = await SmmWalletOperation.findOne({
      businessKey: `smm:${orderId}:RESERVE`, orderId, userId,
      kind: "RESERVE", amountVnd: order.reservedVnd, status: "APPLIED",
    }).session(session)
    if (!reserve) throw new Error("Thiếu bằng chứng giữ tiền; không cho chuẩn bị gửi")
    const path = reservationPath(orderId)
    const user = await User.findOne({ _id: userId, [`${path}.status`]: "reserved",
      [`${path}.amount`]: order.reservedVnd }).session(session).select("money reservedMoney")
    if (!user) throw new Error("Sổ giữ tiền không khớp")
    safeBalance(user)
    const [attempt] = await SmmDispatchAttempt.create([{
      orderId, userId, providerId: order.providerId, attemptToken: randomUUID(),
      phase: "PREPARED", supplierRequestSent: false,
    }], { session })
    order.status = "SUBMITTING"
    order.pollPausedForReview = true
    order.nextProviderPollAt = null
    await order.save({ session })
    return { orderId: String(orderId), attemptToken: attempt.attemptToken,
      phase: "PREPARED" as const, idempotent: false, supplierRequestSent: false as const }
  })
}

/**
 * Manually simulate one of three outcomes; NEVER calls a provider.
 * Acceptance captures the existing reservation; rejection releases it.
 * UNKNOWN keeps money reserved and forbids automatic second submission.
 */
export async function qaSimulateSmmDispatchResult(input: {
  userId: string
  orderId: string
  attemptToken: string
  outcome: SmmQaDispatchOutcome
  /** One-shot QA worker claim; manual simulator has no claim token. */
  workerClaimToken?: string
}) {
  const userId = id(input.userId)
  const orderId = id(input.orderId)
  if (!/^[0-9a-f-]{36}$/i.test(input.attemptToken) ||
    !["ACCEPTED", "REJECTED", "UNKNOWN"].includes(input.outcome)) {
    throw new Error("Kết quả mô phỏng NCC không hợp lệ")
  }
  return withQaTransaction(async session => {
    const order = await SmmOrder.findOne({ _id: orderId, userId, qaSandbox: true }).session(session)
    const attempt = await SmmDispatchAttempt.findOne({ orderId, userId, attemptToken: input.attemptToken }).session(session)
    if (!order || !attempt || attempt.supplierRequestSent) throw new Error("Thiếu send-intent QA hợp lệ")
    if (attempt.workerState === "CLAIMED") {
      if (!input.workerClaimToken || attempt.workerClaimToken !== input.workerClaimToken) {
        throw new Error("Send-intent đã được worker nhận; không cho quyết toán bên ngoài")
      }
    } else if (input.workerClaimToken ||
               (attempt.workerState === "REVIEW_REQUIRED" && attempt.phase !== "UNKNOWN")) {
      throw new Error("Claim worker không hợp lệ hoặc cần đối soát hai admin")
    }
    const decision = smmQaDispatchResult(attempt.phase, input.outcome)
    // P33: audit FINANCIAL and send-intent evidence in the same snapshot as
    // the proposed wallet write OR idempotent terminal return. No NCC I/O.
    // Use bounded journal reads; >4 terminal rows are categorically unsafe.
    const reserveRows = await SmmWalletOperation.find({ orderId, kind: "RESERVE" })
      .session(session).limit(3).lean()
    const settlementRows = await SmmWalletOperation.find({
      orderId, kind: { $in: ["CAPTURE", "RELEASE", "REFUND"] },
    }).session(session).limit(5).lean()
    const path = reservationPath(orderId)
    const reservationStatus = attempt.phase === "PREPARED" || attempt.phase === "UNKNOWN"
      ? "reserved" : attempt.phase === "ACCEPTED" ? "consumed" : "released"
    const walletReservationMatches = Boolean(await User.exists({
      _id: userId, [`${path}.status`]: reservationStatus, [`${path}.amount`]: order.reservedVnd,
      ...(reservationStatus === "reserved" ? { reservedMoney: { $gte: order.reservedVnd } } : {}),
    }).session(session))
    if (!smmQaDispatchSettlementEvidenceIntact({
      orderId: String(orderId), userId: String(userId), providerId: String(order.providerId),
      attemptOrderId: String(attempt.orderId), attemptUserId: String(attempt.userId),
      attemptProviderId: String(attempt.providerId), attemptToken: attempt.attemptToken,
      attemptPhase: attempt.phase, workerState: attempt.workerState,
      workerClaimToken: attempt.workerClaimToken, workerClaimedAt: attempt.workerClaimedAt,
      providedWorkerClaimToken: input.workerClaimToken,
      workerFinalizedAt: attempt.workerFinalizedAt, resultRecordedAt: attempt.resultRecordedAt,
      supplierRequestSent: attempt.supplierRequestSent, orderStatus: order.status,
      qaSandbox: order.qaSandbox, hasUpstreamId: Boolean(order.upstreamOrderId),
      pollPausedForReview: Boolean(order.pollPausedForReview),
      nextProviderPollAt: order.nextProviderPollAt,
      reservedVnd: order.reservedVnd, chargedVnd: order.chargedVnd,
      refundedVnd: order.refundedVnd, walletReservationMatches,
      reserveRows: reserveRows.map(r => ({ orderId: String(r.orderId), userId: String(r.userId),
        businessKey: r.businessKey, kind: r.kind, status: r.status, amountVnd: r.amountVnd })),
      settlementRows: settlementRows.map(r => ({ orderId: String(r.orderId), userId: String(r.userId),
        businessKey: r.businessKey, kind: r.kind, status: r.status, amountVnd: r.amountVnd })),
      outcome: input.outcome,
    })) throw new Error("P33: send-intent, khoản giữ ví hoặc bút toán quyết toán QA sai lệch")
    if (decision.idempotent) {
      return { orderId: String(orderId), status: order.status, phase: attempt.phase, idempotent: true }
    }
    if (order.status !== "SUBMITTING" || !order.pollPausedForReview || order.upstreamOrderId) {
      throw new Error("Trạng thái send-intent và đơn không đồng nhất")
    }
    const amount = order.reservedVnd
    if (!Number.isSafeInteger(amount) || amount <= 0 || order.chargedVnd !== 0 || order.refundedVnd !== 0) {
      throw new Error("Số dư khoản giữ của đơn không hợp lệ")
    }
    if (input.outcome !== "UNKNOWN") {
      const path = reservationPath(orderId)
      const isCapture = input.outcome === "ACCEPTED"
      const updated = await User.findOneAndUpdate({
        _id: userId, [`${path}.status`]: "reserved", [`${path}.amount`]: amount,
        reservedMoney: { $gte: amount }, ...(isCapture ? { money: { $gte: amount } } : {}),
      }, {
        $inc: isCapture ? { money: -amount, reservedMoney: -amount } : { reservedMoney: -amount },
        $set: { [`${path}.status`]: isCapture ? "consumed" : "released", [`${path}.updatedAt`]: new Date() },
      }, { new: true, session, projection: { money: 1, reservedMoney: 1 } })
      if (!updated) throw new Error("Không thể quyết toán khoản giữ; rollback")
      safeBalance(updated)
      const kind = isCapture ? "CAPTURE" : "RELEASE"
      await SmmWalletOperation.create([{
        businessKey: `smm:${orderId}:${kind}`, orderId, userId, kind,
        amountVnd: amount, status: "APPLIED",
      }], { session })
      if (isCapture) {
        await LogBalance.create([{
          userId, moneyBefore: updated.money + amount, moneyAfter: updated.money,
          moneyChange: -amount, content: `SMM QA CAPTURE ${orderId}`,
        }], { session })
        order.chargedVnd = amount
      }
    }
    order.status = decision.orderStatus
    // Accepted sandbox attempts deliberately have no real upstreamOrderId.
    order.pollPausedForReview = true
    order.nextProviderPollAt = null
    await order.save({ session })
    attempt.phase = input.outcome
    attempt.workerState = input.outcome === "UNKNOWN" ? "REVIEW_REQUIRED" : "DONE"
    attempt.workerFinalizedAt = new Date()
    attempt.resultRecordedAt = new Date()
    await attempt.save({ session })
    return { orderId: String(orderId), status: order.status, phase: attempt.phase,
      idempotent: false, supplierRequestSent: false as const }
  })
}

/**
 * P45.4: real production settlement AFTER CAPTURE.
 * Supplier status is evidence, NOT permission to move money. Every terminal
 * decision is independently confirmed by two VNHOST administrators, in a
 * majority-committed MongoDB transaction with a full SMM/LogBalance audit.
 * No supplier HTTP call, no replay, no synthetic/QA money.
 */
import mongoose, { Types, type ClientSession } from "mongoose"
import { assertP45ProductionDatabase } from "./live-checkout.service"
import { assertSmmAdminPermission } from "./admin-rbac.service"
import { canSmmAdminAccess } from "@/lib/smm/admin-rbac"
import { isSeparateLiveApprover } from "@/lib/smm/live-review"
import { SmmAdminAssignment } from "@/models/smm-admin-assignment.model"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmLiveDispatch } from "@/models/smm-live-dispatch.model"
import { SmmLiveTerminalReview } from "@/models/smm-live-terminal-review.model"
import { SmmProviderObservation } from "@/models/smm-provider-observation.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { User } from "@/models/user.model"
import { LogBalance } from "@/models/log.model"
import { liveCaptureBalanceLogIntact, liveCapturedJournalIntact,
  liveTerminalEvidenceHash, validateLiveTerminalDecision } from "@/lib/smm/live-terminal-settlement"

function oid(raw: string) {
  if (!/^[a-f0-9]{24}$/i.test(raw)) throw new Error("MongoDB ObjectId không hợp lệ")
  return new Types.ObjectId(raw)
}
const reservationPath = (orderId: Types.ObjectId) => `balanceReservations.${String(orderId)}`
const captureContent = (orderId: Types.ObjectId) => `SMM LIVE CAPTURE ${String(orderId)}`
const refundContent = (orderId: Types.ObjectId) => `SMM LIVE REFUND ${String(orderId)}`

export interface LiveTerminalInput {
  actorId: string; orderId: string; observationId: string; refundVnd: number; evidenceRef: string
}

async function assertReady() {
  await assertP45ProductionDatabase()
  if (process.env.SMM_LIVE_TERMINAL_SETTLEMENT_ENABLED !== "true") {
    throw new Error("Chưa cấu hình quy trình đối soát tiền sau CAPTURE")
  }
  const indices = await SmmLiveTerminalReview.collection.listIndexes().toArray()
  if (!indices.some(idx => idx.unique === true && !idx.sparse && !idx.partialFilterExpression &&
      Object.keys(idx.key).length === 1 && idx.key.orderId === 1)) {
    throw new Error("Thiếu unique index smm_live_terminal_reviews(orderId)")
  }
}

async function requireAdmin(actorId: Types.ObjectId, session: ClientSession) {
  const admin = await User.findOne({ _id: actorId, admin: 1, banned: 0 })
    .session(session).select("_id")
  if (!admin) throw new Error("Admin VNHOST không hoạt động")
  const assignment = await SmmAdminAssignment.findOne({ userId: actorId })
    .session(session).select("role").lean()
  if (!canSmmAdminAccess(true, assignment?.role ?? null, "orders.review")) {
    throw new Error("Admin không được phép quyết toán tiền SMM")
  }
}

async function inspectCapturedOrder(orderId: Types.ObjectId, observationId: Types.ObjectId,
  refundVnd: number, evidenceRef: string, session: ClientSession) {
  const order = await SmmOrder.findOne({ _id: orderId, qaSandbox: false,
    status: "PROCESSING", chargedVnd: { $gt: 0 }, refundedVnd: 0,
    pollPausedForReview: true, upstreamOrderId: { $type: "string" },
  }).session(session)
  if (!order || !order.upstreamOrderId || order.chargedVnd !== order.reservedVnd) {
    throw new Error("Đơn không phải đơn LIVE đã CAPTURE và đang chờ đối soát")
  }
  if (order.pollLeaseUntil instanceof Date && order.pollLeaseUntil.getTime() > Date.now()) {
    throw new Error("Worker NCC vẫn giữ khóa đối soát")
  }
  const dispatch = await SmmLiveDispatch.findOne({ orderId, state: "SETTLED",
    userId: order.userId, providerId: order.providerId,
    upstreamOrderId: order.upstreamOrderId }).session(session).lean()
  if (!dispatch) throw new Error("Không có send-intent LIVE đã quyết toán đúng NCC")

  const observation = await SmmProviderObservation.findOne({ _id: observationId,
    orderId, providerId: order.providerId, decision: "REVIEW",
    internalStatusAtObservation: "PROCESSING" }).session(session).lean()
  const newest = await SmmProviderObservation.findOne({ orderId })
    .session(session).sort({ lastSeenAt: -1, _id: -1 }).select("_id").lean()
  if (!observation || !newest || String(newest._id) !== String(observationId) ||
      !/^[a-f0-9]{64}$/i.test(observation.observationHash) ||
      order.lastProviderStatus !== observation.upstreamStatus) {
    throw new Error("Chứng cứ NCC không phải quan sát REVIEW mới nhất cùng đơn")
  }
  const decision = validateLiveTerminalDecision({
    upstreamStatus: observation.upstreamStatus, chargedVnd: order.chargedVnd,
    refundVnd, evidenceRef,
  })
  const ops = await SmmWalletOperation.find({ orderId }).session(session).limit(5).lean()
  if (!liveCapturedJournalIntact({ orderId: String(orderId), userId: String(order.userId),
    amount: order.chargedVnd,
    rows: ops.map(op => ({ businessKey: op.businessKey, orderId: String(op.orderId),
      userId: String(op.userId), kind: op.kind, status: op.status, amountVnd: op.amountVnd })) })) {
    throw new Error("Sổ SMM CAPTURE không đầy đủ hoặc đã xuất hiện hoàn tiền")
  }
  const captureLogs = await LogBalance.find({ userId: order.userId, content: captureContent(orderId) })
    .session(session).limit(3).lean()
  if (!liveCaptureBalanceLogIntact({ orderId: String(orderId), userId: String(order.userId),
    chargedVnd: order.chargedVnd,
    rows: captureLogs.map(row => ({ userId: String(row.userId), content: row.content,
      moneyBefore: row.moneyBefore, moneyAfter: row.moneyAfter, moneyChange: row.moneyChange })) })) {
    throw new Error("LogBalance CAPTURE thiếu, sai số tiền hoặc bị trùng")
  }
  if (await LogBalance.exists({ userId: order.userId, content: refundContent(orderId) }).session(session)) {
    throw new Error("Đã có LogBalance REFUND; không được ghi hoàn tiền lần hai")
  }
  const path = reservationPath(orderId)
  const user = await User.findOne({ _id: order.userId,
    [`${path}.status`]: "consumed", [`${path}.amount`]: order.chargedVnd,
  }).session(session).select("money reservedMoney")
  if (!user || !Number.isSafeInteger(user.money) || !Number.isSafeInteger(user.reservedMoney) ||
      user.money < user.reservedMoney || user.reservedMoney < 0 ||
      !Number.isSafeInteger(user.money + refundVnd)) {
    throw new Error("Ví VNHOST không hợp lệ hoặc hoàn tiền có nguy cơ tràn số")
  }
  const evidenceDigest = liveTerminalEvidenceHash({
    orderId: String(orderId), userId: String(order.userId), providerId: String(order.providerId),
    observationId: String(observationId), observationHash: observation.observationHash,
    upstreamOrderId: order.upstreamOrderId, upstreamStatus: decision.upstreamStatus,
    chargedVnd: decision.chargedVnd, refundVnd: decision.refundVnd, evidenceRef: decision.evidenceRef,
  })
  return { order, observation, decision, evidenceDigest }
}

async function transaction<T>(work: (session: ClientSession) => Promise<T>) {
  await assertReady()
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(() => work(session), {
      readConcern: { level: "snapshot" }, writeConcern: { w: "majority" },
    })
    if (result === undefined) throw new Error("Không rõ kết quả transaction")
    return result
  } finally { await session.endSession() }
}

export async function proposeLiveTerminalSettlement(input: LiveTerminalInput) {
  const actor = oid(input.actorId), orderId = oid(input.orderId), observationId = oid(input.observationId)
  await assertSmmAdminPermission(input.actorId, "orders.review")
  return transaction(async session => {
    await requireAdmin(actor, session)
    const { order, observation, decision, evidenceDigest } =
      await inspectCapturedOrder(orderId, observationId, input.refundVnd, input.evidenceRef, session)
    const existing = await SmmLiveTerminalReview.findOne({ orderId }).session(session)
    if (existing) {
      if (existing.state === "PENDING" && String(existing.proposedBy) === String(actor) &&
          existing.evidenceDigest === evidenceDigest) {
        return { orderId: String(orderId), state: "PENDING" as const, idempotent: true, evidenceDigest }
      }
      throw new Error("Đã có hồ sơ terminal bất biến; không thể thay đổi bằng chứng")
    }
    await SmmLiveTerminalReview.create([{
      orderId, userId: order.userId, providerId: order.providerId,
      observationId, observationHash: observation.observationHash,
      upstreamOrderId: order.upstreamOrderId, upstreamStatus: decision.upstreamStatus,
      terminalStatus: decision.terminalStatus, chargedVnd: decision.chargedVnd,
      refundVnd: decision.refundVnd, evidenceRef: decision.evidenceRef,
      evidenceDigest, proposedBy: actor, state: "PENDING",
    }], { session })
    return { orderId: String(orderId), state: "PENDING" as const, idempotent: false, evidenceDigest }
  })
}

export async function approveLiveTerminalSettlement(input: LiveTerminalInput) {
  const actor = oid(input.actorId), orderId = oid(input.orderId), observationId = oid(input.observationId)
  await assertSmmAdminPermission(input.actorId, "orders.review")
  return transaction(async session => {
    await requireAdmin(actor, session)
    const { order, observation, decision, evidenceDigest } =
      await inspectCapturedOrder(orderId, observationId, input.refundVnd, input.evidenceRef, session)
    const review = await SmmLiveTerminalReview.findOne({ orderId, state: "PENDING" }).session(session)
    if (!review || !isSeparateLiveApprover(String(review.proposedBy), String(actor)) ||
        review.evidenceDigest !== evidenceDigest ||
        String(review.userId) !== String(order.userId) ||
        String(review.providerId) !== String(order.providerId) ||
        String(review.observationId) !== String(observationId) ||
        review.observationHash !== observation.observationHash ||
        review.upstreamOrderId !== order.upstreamOrderId ||
        review.upstreamStatus !== decision.upstreamStatus ||
        review.terminalStatus !== decision.terminalStatus ||
        review.chargedVnd !== order.chargedVnd || review.refundVnd !== decision.refundVnd ||
        review.evidenceRef !== decision.evidenceRef) {
      throw new Error("Hai quản trị viên phải độc lập và xác nhận cùng bằng chứng/số tiền hoàn")
    }
    const now = new Date(), refund = decision.refundVnd
    if (refund > 0) {
      const path = reservationPath(orderId)
      const wallet = await User.findOneAndUpdate({ _id: order.userId,
        [`${path}.status`]: "consumed", [`${path}.amount`]: order.chargedVnd,
      }, { $inc: { money: refund } }, {
        new: true, session, projection: { money: 1, reservedMoney: 1 },
      })
      if (!wallet || !Number.isSafeInteger(wallet.money) || !Number.isSafeInteger(wallet.reservedMoney) ||
          wallet.money < refund || wallet.reservedMoney < 0 || wallet.money < wallet.reservedMoney ||
          !Number.isSafeInteger(wallet.money - refund)) {
        throw new Error("Hoàn tiền bị lỗi toán học ví; transaction rollback")
      }
      await SmmWalletOperation.create([{
        businessKey: `smm:${orderId}:REFUND`, orderId, userId: order.userId,
        kind: "REFUND", amountVnd: refund, status: "APPLIED",
      }], { session })
      await LogBalance.create([{
        userId: order.userId, moneyBefore: wallet.money - refund,
        moneyChange: refund, moneyAfter: wallet.money,
        content: refundContent(orderId),
      }], { session })
    }
    order.status = decision.terminalStatus
    order.refundedVnd = refund
    order.pollPausedForReview = true
    order.nextProviderPollAt = null
    review.state = "APPROVED"
    review.approvedBy = actor
    review.resolvedAt = now
    await order.save({ session })
    await review.save({ session })
    return { orderId: String(orderId), state: "APPROVED" as const,
      status: order.status, capturedVnd: order.chargedVnd, refundedVnd: refund,
      walletChanged: refund > 0, supplierRequestSent: false as const }
  })
}

export async function listPendingLiveTerminalSettlements() {
  await assertReady()
  const rows = await SmmLiveTerminalReview.find({ state: "PENDING" })
    .select("orderId observationId proposedBy upstreamStatus refundVnd evidenceRef createdAt")
    .sort({ createdAt: 1 }).limit(50).lean()
  return rows.map(row => ({ orderId: String(row.orderId), observationId: String(row.observationId),
    proposedBy: String(row.proposedBy), upstreamStatus: row.upstreamStatus,
    refundVnd: row.refundVnd, evidenceRef: row.evidenceRef, createdAt: row.createdAt }))
}

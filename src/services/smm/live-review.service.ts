/**
 * P45.3: real UNKNOWN order resolution. This is NOT the synthetic QA reviewer.
 * One administrator proposes documented evidence; a DIFFERENT administrator
 * must approve the exact same evidence and financial operation atomically.
 * Never queries or resends `add` on a disputed supplier order.
 */
import mongoose, { Types, type ClientSession } from "mongoose"
import { assertP45ProductionDatabase } from "./live-checkout.service"
import { assertSmmAdminPermission } from "./admin-rbac.service"
import { canSmmAdminAccess } from "@/lib/smm/admin-rbac"
import { SmmAdminAssignment } from "@/models/smm-admin-assignment.model"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmLiveDispatch } from "@/models/smm-live-dispatch.model"
import { SmmLiveReview } from "@/models/smm-live-review.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { User } from "@/models/user.model"
import {
  canReviewLiveUnknown, isSeparateLiveApprover, liveHeldJournalIntact,
  liveReviewFingerprint, validateLiveReviewInput, type LiveReviewDecision,
} from "@/lib/smm/live-review"

const objectId = (raw: string) => {
  if (!/^[a-f\d]{24}$/i.test(raw)) throw new Error("MongoDB ObjectId không hợp lệ")
  return new Types.ObjectId(raw)
}
const reservationPath = (orderId: Types.ObjectId) => `balanceReservations.${String(orderId)}`

export interface LiveReviewInput {
  actorId: string; orderId: string; decision: LiveReviewDecision
  evidenceRef: string; upstreamOrderId?: string | null
}

async function assertReady() {
  await assertP45ProductionDatabase()
  if (process.env.SMM_LIVE_UNKNOWN_REVIEW_ENABLED !== "true") {
    throw new Error("Quy trình duyệt UNKNOWN live chưa cấu hình")
  }
  const ordersIndex = await SmmOrder.collection.listIndexes().toArray()
  if (!ordersIndex.some(idx => idx.unique === true && idx.partialFilterExpression?.upstreamOrderId?.$type === "string" &&
      Object.keys(idx.key).length === 2 && idx.key.providerId === 1 && idx.key.upstreamOrderId === 1)) {
    throw new Error("Thiếu unique index providerId/upstreamOrderId để chống nhận hai mã NCC trùng")
  }
  const indexes = await SmmLiveReview.collection.listIndexes().toArray()
  if (!indexes.some(idx => idx.unique === true && !idx.partialFilterExpression && !idx.sparse &&
      Object.keys(idx.key).length === 1 && idx.key.orderId === 1)) {
    throw new Error("Thiếu unique index smm_live_reviews(orderId)")
  }
}
async function requireAdmin(id: Types.ObjectId, session: ClientSession) {
  const admin = await User.findOne({ _id: id, admin: 1, banned: 0 }).session(session).select("_id")
  if (!admin) throw new Error("Tài khoản không phải admin VNHOST đang hoạt động")
  const assignment = await SmmAdminAssignment.findOne({ userId: id }).session(session).select("role").lean()
  if (!canSmmAdminAccess(true, assignment?.role ?? null, "orders.review")) {
    throw new Error("Admin không có quyền duyệt đơn SMM")
  }
}
async function requireHeldUnknown(orderId: Types.ObjectId, session: ClientSession) {
  const order = await SmmOrder.findOne({ _id: orderId, qaSandbox: false }).session(session)
  if (!order || order.upstreamOrderId) throw new Error("Đơn không phải UNKNOWN chưa có mã NCC")
  const dispatch = await SmmLiveDispatch.findOne({ orderId }).session(session)
  if (!dispatch || dispatch.upstreamOrderId ||
      String(dispatch.userId) !== String(order.userId) ||
      String(dispatch.providerId) !== String(order.providerId) ||
      !canReviewLiveUnknown({
        state: dispatch.state, orderStatus: order.status, qaSandbox: order.qaSandbox,
        reservedVnd: order.reservedVnd, chargedVnd: order.chargedVnd,
        refundedVnd: order.refundedVnd, claimToken: dispatch.claimToken,
        claimedAt: dispatch.claimedAt, now: new Date(),
      })) throw new Error("Đơn chưa đủ điều kiện duyệt UNKNOWN hoặc worker còn hoạt động")
  const journal = await SmmWalletOperation.find({ orderId }).session(session).limit(4).lean()
  if (!liveHeldJournalIntact({
    orderId: String(orderId), userId: String(order.userId), amount: order.reservedVnd,
    rows: journal.map(row => ({ businessKey: row.businessKey, userId: String(row.userId),
      kind: row.kind, status: row.status, amountVnd: row.amountVnd })),
  })) throw new Error("Không được xử lý UNKNOWN: sổ RESERVE không hợp lệ")
  const path = reservationPath(orderId)
  const wallet = await User.findOne({ _id: order.userId,
    [`${path}.status`]: "reserved", [`${path}.amount`]: order.reservedVnd,
    reservedMoney: { $gte: order.reservedVnd }, money: { $gte: order.reservedVnd },
  }).session(session).select("money reservedMoney")
  if (!wallet || !Number.isSafeInteger(wallet.money) ||
      !Number.isSafeInteger(wallet.reservedMoney) || wallet.money < wallet.reservedMoney) {
    throw new Error("Khoản giữ ví không nhất quán, không được duyệt UNKNOWN")
  }
  return { order, dispatch }
}
async function transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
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

/** First admin locks immutable supplier evidence for one order/worker claim. */
export async function proposeLiveUnknownResolution(input: LiveReviewInput) {
  const evidence = validateLiveReviewInput(input)
  const actor = objectId(input.actorId), orderId = objectId(input.orderId)
  await assertSmmAdminPermission(input.actorId, "orders.review")
  return transaction(async session => {
    await requireAdmin(actor, session)
    const { dispatch } = await requireHeldUnknown(orderId, session)
    const digest = liveReviewFingerprint({ orderId: String(orderId), dispatchId: String(dispatch._id),
      claimToken: dispatch.claimToken!, ...evidence })
    const existing = await SmmLiveReview.findOne({ orderId }).session(session)
    if (existing) {
      if (existing.state === "PENDING" && String(existing.proposedBy) === String(actor) &&
          existing.evidenceDigest === digest) {
        return { orderId: String(orderId), state: "PENDING" as const, idempotent: true, evidenceDigest: digest }
      }
      throw new Error("Đã có hồ sơ đối soát cho đơn này; không thể sửa bằng chứng")
    }
    await SmmLiveReview.create([{
      orderId, dispatchId: dispatch._id, claimToken: dispatch.claimToken,
      proposedBy: actor, ...evidence, evidenceDigest: digest, state: "PENDING",
    }], { session })
    return { orderId: String(orderId), state: "PENDING" as const, idempotent: false, evidenceDigest: digest }
  })
}

/** Second distinct admin approves with identical evidence. No supplier HTTP calls. */
export async function approveLiveUnknownResolution(input: LiveReviewInput) {
  const evidence = validateLiveReviewInput(input)
  const actor = objectId(input.actorId), orderId = objectId(input.orderId)
  await assertSmmAdminPermission(input.actorId, "orders.review")
  return transaction(async session => {
    await requireAdmin(actor, session)
    const { order, dispatch } = await requireHeldUnknown(orderId, session)
    const review = await SmmLiveReview.findOne({ orderId, state: "PENDING" }).session(session)
    const digest = liveReviewFingerprint({ orderId: String(orderId), dispatchId: String(dispatch._id),
      claimToken: dispatch.claimToken!, ...evidence })
    if (!review || !isSeparateLiveApprover(String(review.proposedBy), String(actor)) ||
        String(review.dispatchId) !== String(dispatch._id) || review.claimToken !== dispatch.claimToken ||
        review.evidenceDigest !== digest || review.decision !== evidence.decision ||
        review.evidenceRef !== evidence.evidenceRef || (review.upstreamOrderId ?? null) !== evidence.upstreamOrderId) {
      throw new Error("Hai admin phải độc lập và duyệt chính xác cùng bằng chứng NCC")
    }
    const now = new Date()
    if (evidence.decision === "NO_UPSTREAM_ORDER") {
      // NO_UPSTREAM_ORDER requires strong manual supplier confirmation by TWO admins;
      // lack of a response or absence in a search is NOT sufficient proof.
      const amount = order.reservedVnd
      const path = reservationPath(orderId)
      const wallet = await User.findOneAndUpdate({ _id: order.userId,
        [`${path}.status`]: "reserved", [`${path}.amount`]: amount,
        reservedMoney: { $gte: amount }, money: { $gte: amount },
      }, { $inc: { reservedMoney: -amount },
        $set: { [`${path}.status`]: "released", [`${path}.updatedAt`]: now },
      }, { new: true, session, projection: { money: 1, reservedMoney: 1 } })
      if (!wallet || !Number.isSafeInteger(wallet.money) || !Number.isSafeInteger(wallet.reservedMoney) ||
          wallet.reservedMoney < 0 || wallet.money < wallet.reservedMoney) {
        throw new Error("Ví không hợp lệ; rollback release")
      }
      await SmmWalletOperation.create([{
        businessKey: `smm:${orderId}:RELEASE`, orderId, userId: order.userId,
        kind: "RELEASE", amountVnd: amount, status: "APPLIED",
      }], { session })
      order.status = "REJECTED"
      order.reservedVnd = amount // immutable paid quote / released amount retained for audit
      order.pollPausedForReview = true
      dispatch.state = "RESOLVED_NO_ORDER"
    } else {
      // Save NCC ID inside the same transaction. Existing worker settles the held
      // payment on its NEXT run; never re-submit to the supplier.
      order.status = "SUBMITTING"
      order.upstreamOrderId = evidence.upstreamOrderId!
      order.pollPausedForReview = false
      dispatch.state = "UPSTREAM_ACCEPTED"
      dispatch.upstreamOrderId = evidence.upstreamOrderId!
    }
    review.state = "APPROVED"
    review.approvedBy = actor
    review.resolvedAt = now
    await order.save({ session })
    await dispatch.save({ session })
    await review.save({ session })
    return { orderId: String(orderId), state: "APPROVED" as const, decision: evidence.decision,
      action: evidence.decision === "NO_UPSTREAM_ORDER" ? "HOLD_RELEASED" as const : "CAPTURE_PENDING" as const,
      supplierRequestSent: false as const }
  })
}

/** Limited summary for existing SMM admin reconciliation page. */
export async function listPendingLiveUnknownReviews() {
  await assertReady()
  const rows = await SmmLiveReview.find({ state: "PENDING" })
    .select("orderId proposedBy decision evidenceRef upstreamOrderId createdAt")
    .sort({ createdAt: 1 }).limit(50).lean()
  return rows.map(row => ({ orderId: String(row.orderId), proposedBy: String(row.proposedBy),
    decision: row.decision, evidenceRef: row.evidenceRef, upstreamOrderId: row.upstreamOrderId ?? null,
    createdAt: row.createdAt }))
}

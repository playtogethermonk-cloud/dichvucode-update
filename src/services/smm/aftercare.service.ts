/** Customer requests and admin decisions; approved requests persist a one-shot supplier outbox. No provider HTTP or wallet mutations here. */
import mongoose, { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmService } from "@/models/smm-service.model"
import { SmmAftercareRequest } from "@/models/smm-aftercare-request.model"
import { SmmLiveDispatch } from "@/models/smm-live-dispatch.model"
import { SmmLiveAftercareDispatch } from "@/models/smm-live-aftercare-dispatch.model"
import { assertLiveAftercareDatabase } from "./live-aftercare.service"
import { liveAftercarePayloadHash } from "@/lib/smm/live-aftercare"
import { assertSmmAdminPermission } from "./admin-rbac.service"
import { canRequestSmmAftercare, smmAftercareWriteEnabled, type SmmAftercareKind } from "@/lib/smm/aftercare"

function oid(raw: string) {
  if (!/^[a-f0-9]{24}$/i.test(raw)) throw new TRPCError({ code: "BAD_REQUEST", message: "ID không hợp lệ" })
  return new Types.ObjectId(raw)
}
function checkEnabled() {
  if (!smmAftercareWriteEnabled(process.env.SMM_MODE, process.env.SMM_AFTERCARE_REQUESTS_ENABLED)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Gửi/xử lý yêu cầu SMM đang tắt" })
  }
}
function publicAftercare(r: {
  _id: unknown; orderId: unknown; kind: string; status: string;
  reason: string; adminNote?: string | null; createdAt?: Date;
  reviewedAt?: Date | null; userId?: unknown;
}) {
  return { id: String(r._id), orderId: String(r.orderId),
    ...(r.userId ? { userId: String(r.userId) } : {}), kind: r.kind, status: r.status,
    reason: r.reason, adminNote: r.adminNote ?? "", createdAt: r.createdAt ?? null, reviewedAt: r.reviewedAt ?? null }
}

/** Exposes only the user's eligible orders, not customer links or supplier secrets. */
export async function listMySmmAftercareOrders(rawUserId: string) {
  await connectDB()
  const userId = oid(rawUserId)
  const orders = await SmmOrder.find({ userId, qaSandbox: { $ne: true }, upstreamOrderId: { $type: "string" } })
    .select("_id serviceId status upstreamOrderId")
    .sort({ createdAt: -1 }).limit(40).lean()
  const serviceIds = orders.map(o => o.serviceId)
  const services = await SmmService.find({ _id: { $in: serviceIds } }).select("_id canRefill canCancel").lean()
  const capabilities = new Map(services.map(s => [String(s._id), s]))
  return orders.map(o => {
    const service = capabilities.get(String(o.serviceId))
    return { id: String(o._id), status: o.status,
      canCancel: canRequestSmmAftercare({ kind: "CANCEL", orderStatus: o.status,
        hasUpstreamId: Boolean(o.upstreamOrderId), qaSandbox: false,
        serviceCanCancel: service?.canCancel === true, serviceCanRefill: service?.canRefill === true }),
      canRefill: canRequestSmmAftercare({ kind: "REFILL", orderStatus: o.status,
        hasUpstreamId: Boolean(o.upstreamOrderId), qaSandbox: false,
        serviceCanCancel: service?.canCancel === true, serviceCanRefill: service?.canRefill === true }),
    }
  })
}

export async function listMySmmAftercareRequests(rawUserId: string) {
  await connectDB()
  const rows = await SmmAftercareRequest.find({ userId: oid(rawUserId) }).sort({ createdAt: -1 }).limit(50).lean()
  return rows.map(publicAftercare)
}

export async function requestSmmAftercare(rawUserId: string, rawOrderId: string, kind: SmmAftercareKind, reason: string) {
  checkEnabled()
  await connectDB()
  const userId = oid(rawUserId), orderId = oid(rawOrderId)
  const note = reason.trim()
  if (note.length < 3 || note.length > 500) throw new TRPCError({ code: "BAD_REQUEST", message: "Lý do phải dài 3–500 ký tự" })
  const order = await SmmOrder.findOne({ _id: orderId, userId, qaSandbox: { $ne: true } })
    .select("_id serviceId providerId status upstreamOrderId qaSandbox").lean()
  if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn hợp lệ" })
  const service = await SmmService.findById(order.serviceId).select("canCancel canRefill").lean()
  const eligible = canRequestSmmAftercare({
    kind, orderStatus: order.status, hasUpstreamId: Boolean(order.upstreamOrderId),
    qaSandbox: order.qaSandbox === true, serviceCanCancel: service?.canCancel === true,
    serviceCanRefill: service?.canRefill === true,
  })
  if (!eligible) throw new TRPCError({ code: "BAD_REQUEST", message: "Đơn không đủ điều kiện yêu cầu hậu mãi" })
  const pending = { orderId, kind, status: "PENDING" as const }
  const existing = await SmmAftercareRequest.findOne(pending).lean()
  if (existing) return { ...publicAftercare(existing), idempotent: true }
  try {
    const created = await SmmAftercareRequest.create({ ...pending, userId, providerId: order.providerId, reason: note })
    return { ...publicAftercare(created), idempotent: false }
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const concurrent = await SmmAftercareRequest.findOne(pending).lean()
      if (concurrent) return { ...publicAftercare(concurrent), idempotent: true }
    }
    throw error
  }
}

export async function adminListSmmAftercare() {
  await connectDB()
  const rows = await SmmAftercareRequest.find().sort({ createdAt: -1 }).limit(100).lean()
  return rows.map(r => publicAftercare({ ...r, userId: r.userId }))
}

/** Approval means ONLY an internal review decision; it does not alter an order or NCC. */
/** Approval and supplier outbox are committed atomically. No provider HTTP in transaction.
 * A declined request remains an internal event and never creates an outbound attempt.
 */
export async function adminReviewSmmAftercare(rawRequestId: string, rawAdminId: string,
  decision: "APPROVED" | "DECLINED", adminNote: string) {
  checkEnabled()
  await connectDB()
  const requestId = oid(rawRequestId), actor = oid(rawAdminId)
  const note = adminNote.trim()
  if (note.length < 3 || note.length > 500) throw new TRPCError({ code: "BAD_REQUEST", message: "Cần ghi chú xử lý 3–500 ký tự" })
  await assertSmmAdminPermission(String(actor), "aftercare.review")
  // Approval is a supplier-writing operation, not the old internal-only review.
  // Enforce full live configuration and indexes BEFORE changing request status.
  if (decision === "APPROVED") await assertLiveAftercareDatabase()
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(async () => {
      const request = await SmmAftercareRequest.findOne({ _id: requestId, status: "PENDING" }).session(session)
      if (!request) throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu đã được xử lý hoặc không tồn tại" })
      if (decision === "APPROVED") {
        const order = await SmmOrder.findOne({ _id: request.orderId, userId: request.userId,
          providerId: request.providerId, qaSandbox: false,
          upstreamOrderId: { $type: "string" } }).session(session).lean()
        if (!order || !order.upstreamOrderId) throw new Error("Đơn NCC không tồn tại hoặc không còn hợp lệ")
        const service = await SmmService.findOne({ _id: order.serviceId,
          providerId: request.providerId }).session(session).lean()
        if (!service || !canRequestSmmAftercare({ kind: request.kind, orderStatus: order.status,
          hasUpstreamId: true, qaSandbox: false, serviceCanCancel: service.canCancel === true,
          serviceCanRefill: service.canRefill === true })) {
          throw new Error("Yêu cầu không còn đủ điều kiện gửi NCC")
        }
        const supplierOrder = await SmmLiveDispatch.findOne({ orderId: request.orderId,
          userId: request.userId, providerId: request.providerId,
          upstreamOrderId: order.upstreamOrderId, state: "SETTLED" }).session(session).lean()
        if (!supplierOrder) throw new Error("Chưa có bằng chứng NCC đã nhận đơn và quyết toán")
        const previous = await SmmLiveAftercareDispatch.findOne({ orderId: request.orderId,
          kind: request.kind }).session(session).lean()
        if (previous) throw new Error("Đơn đã có phiếu NCC cùng loại; không gửi lần hai")
        const payload = { requestId: String(requestId), orderId: String(request.orderId),
          userId: String(request.userId), providerId: String(request.providerId),
          kind: request.kind, upstreamOrderId: order.upstreamOrderId }
        await SmmLiveAftercareDispatch.create([{
          ...payload, requestId, orderId: request.orderId, userId: request.userId,
          providerId: request.providerId, payloadHash: liveAftercarePayloadHash(payload),
          state: "PENDING",
        }], { session })
      }
      request.status = decision
      request.adminNote = note
      request.reviewedBy = actor
      request.reviewedAt = new Date()
      await request.save({ session })
      return { ...publicAftercare(request), supplierOutboxCreated: decision === "APPROVED" }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (!result) throw new Error("Không rõ kết quả ghi yêu cầu; cần kiểm tra trạng thái")
    return result
  } finally { await session.endSession() }
}

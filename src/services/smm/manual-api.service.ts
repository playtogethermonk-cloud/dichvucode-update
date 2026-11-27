import mongoose, { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmManualReviewEvent } from "@/models/smm-manual-review-event.model"
import { smmManualApiEnabled, validateSmmManualReview } from "@/lib/smm/manual-api"
/** QA ONLY: no supplier API, User model, or wallet dependency. */
export async function assertSmmManualQaGate() {
  // Reject unsafe configurations BEFORE connecting to any database.
  if (process.env.NODE_ENV !== "development" || process.env.SMM_MODE !== "mock" ||
    process.env.SMM_MANUAL_API_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
    process.env.SMM_CHECKOUT_ENABLED !== "false" ||
    !/(?:^|[_-])(staging|sandbox|test|qa)(?:$|[_-])/i.test(process.env.SMM_MANUAL_API_STAGING_DB_NAME ?? "")) {
    throw new Error("Manual API chỉ chạy ở staging được xác nhận")
  }
  await connectDB()
  if (!smmManualApiEnabled({ nodeEnv: process.env.NODE_ENV, mode: process.env.SMM_MODE,
    enabled: process.env.SMM_MANUAL_API_ENABLED, checkout: process.env.SMM_CHECKOUT_ENABLED,
    expectedDb: process.env.SMM_MANUAL_API_STAGING_DB_NAME,
    connectedDb: mongoose.connection.db?.databaseName })) throw new Error("Không được gọi manual API trên database này")
}
export async function listSmmManualQaOrders() {
  await assertSmmManualQaGate()
  const docs = await SmmOrder.find({ qaSandbox: true }).select("_id status quantity reservedVnd chargedVnd refundedVnd")
    .sort({ createdAt: -1 }).limit(30).lean()
  return docs.map(o => ({ orderId: String(o._id), status: o.status, quantity: o.quantity,
    reservedVnd: o.reservedVnd, chargedVnd: o.chargedVnd, refundedVnd: o.refundedVnd }))
}
export async function flagSmmManualQaReview(raw: unknown) {
  await assertSmmManualQaGate()
  const input = validateSmmManualReview(raw)
  const orderId = new Types.ObjectId(input.orderId)
  const order = await SmmOrder.findOne({ _id: orderId, qaSandbox: true }).select("_id").lean()
  if (!order) throw new Error("Không tìm thấy đơn QA")
  const filter = { orderId, requestId: input.requestId }
  // Idempotent only for identical replay. Any mismatch with same requestId is a conflict.
  const previous = await SmmManualReviewEvent.findOne(filter).lean()
  if (previous) {
    if (previous.note !== input.note) throw new Error("requestId đã dùng với nội dung khác")
    return { id: String(previous._id), action: previous.action, idempotent: true }
  }
  try {
    const created = await SmmManualReviewEvent.create({ ...filter, note: input.note, action: "FLAG_FOR_REVIEW" })
    return { id: String(created._id), action: created.action, idempotent: false }
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      const existing = await SmmManualReviewEvent.findOne(filter).lean()
      if (existing?.note === input.note) return { id: String(existing._id), action: existing.action, idempotent: true }
    }
    throw err
  }
}

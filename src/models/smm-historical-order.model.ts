import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import type { HistoricalStatus } from "@/lib/smm/legacy-orders"
export interface ISmmHistoricalOrder extends Document {
  sourceId: string; sourceSha256: string; legacyOrderId: string
  userId: mongoose.Types.ObjectId; serviceExternalId: string; link: string
  quantity: number; amountVnd: number; status: HistoricalStatus; placedAt: Date
  rowSha256: string
}
const schema = new Schema<ISmmHistoricalOrder>({
  sourceId: { type: String, required: true, maxlength: 48 },
  sourceSha256: { type: String, required: true, maxlength: 64 },
  legacyOrderId: { type: String, required: true, maxlength: 80 },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  serviceExternalId: { type: String, required: true, maxlength: 80 },
  link: { type: String, required: true, maxlength: 2048 },
  quantity: { type: Number, required: true, min: 1 },
  amountVnd: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["PENDING", "PROCESSING", "COMPLETED", "PARTIAL", "CANCELED", "FAILED", "UNKNOWN"], required: true },
  placedAt: { type: Date, required: true },
  rowSha256: { type: String, required: true, maxlength: 64 },
}, { timestamps: true, collection: "smm_historical_orders" })
schema.index({ sourceId: 1, legacyOrderId: 1 }, { unique: true })
schema.index({ userId: 1, placedAt: -1 })
export const SmmHistoricalOrder = registerModel<ISmmHistoricalOrder>("SmmHistoricalOrder", schema)

import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** Admin-reviewed INTERNAL requests only. No provider-side cancel/refill commands. */
export interface ISmmAftercareRequest extends Document {
  orderId: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  providerId: mongoose.Types.ObjectId
  kind: "CANCEL" | "REFILL"
  status: "PENDING" | "APPROVED" | "DECLINED"
  reason: string
  adminNote?: string
  reviewedBy?: mongoose.Types.ObjectId
  reviewedAt?: Date
}
const schema = new Schema<ISmmAftercareRequest>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true },
  kind: { type: String, enum: ["CANCEL", "REFILL"], required: true },
  status: { type: String, enum: ["PENDING", "APPROVED", "DECLINED"], default: "PENDING" },
  reason: { type: String, trim: true, required: true, maxlength: 500 },
  adminNote: { type: String, trim: true, maxlength: 500, default: "" },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  reviewedAt: { type: Date, default: null },
}, { collection: "smm_aftercare_requests", timestamps: true })
// One pending request per kind/order even when two browser tabs submit together.
schema.index({ orderId: 1, kind: 1 }, { unique: true, partialFilterExpression: { status: "PENDING" } })
schema.index({ status: 1, createdAt: -1 })
export const SmmAftercareRequest = registerModel<ISmmAftercareRequest>("SmmAftercareRequest", schema)

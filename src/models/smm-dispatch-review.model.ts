import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** QA-only immutable two-person evidence record; never routes to live checkout. */
export interface ISmmDispatchReview extends Document {
  orderId: mongoose.Types.ObjectId
  attemptToken: string
  proposedBy: mongoose.Types.ObjectId
  approvedBy?: mongoose.Types.ObjectId
  decision: "ACCEPTED" | "REJECTED"
  evidenceRef: string
  evidenceDigest: string
  state: "PENDING" | "APPROVED"
  resolvedAt?: Date
}
const schema = new Schema<ISmmDispatchReview>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true },
  attemptToken: { type: String, required: true, maxlength: 70 },
  proposedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  decision: { type: String, enum: ["ACCEPTED", "REJECTED"], required: true },
  evidenceRef: { type: String, required: true, maxlength: 67 },
  evidenceDigest: { type: String, required: true, minlength: 64, maxlength: 64 },
  state: { type: String, enum: ["PENDING", "APPROVED"], default: "PENDING" },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true, collection: "smm_dispatch_reviews" })
schema.index({ orderId: 1 }, { unique: true })
schema.index({ state: 1, createdAt: -1 })
export const SmmDispatchReview = registerModel<ISmmDispatchReview>("SmmDispatchReview", schema)

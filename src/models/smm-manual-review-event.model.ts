import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Immutable QA-only manual review request. NO canonical order or wallet modification. */
export interface ISmmManualReviewEvent extends Document {
  orderId: mongoose.Types.ObjectId
  requestId: string
  note: string
  action: "FLAG_FOR_REVIEW"
  createdAt: Date
}
const schema = new Schema<ISmmManualReviewEvent>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true, index: true },
  requestId: { type: String, required: true, maxlength: 80 },
  note: { type: String, required: true, maxlength: 500 },
  action: { type: String, enum: ["FLAG_FOR_REVIEW"], required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "smm_manual_review_events" })
schema.index({ orderId: 1, requestId: 1 }, { unique: true })
export const SmmManualReviewEvent = registerModel<ISmmManualReviewEvent>("SmmManualReviewEvent", schema)

import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** Immutable proposal with one distinct approving administrator; NEVER shares QA reviews. */
export interface ISmmLiveReview extends Document {
  createdAt: Date
  orderId: mongoose.Types.ObjectId
  dispatchId: mongoose.Types.ObjectId
  claimToken: string
  proposedBy: mongoose.Types.ObjectId
  approvedBy?: mongoose.Types.ObjectId | null
  decision: "PROVIDER_ACCEPTED" | "NO_UPSTREAM_ORDER"
  evidenceRef: string
  evidenceDigest: string
  upstreamOrderId?: string | null
  state: "PENDING" | "APPROVED"
  resolvedAt?: Date | null
}
const schema = new Schema<ISmmLiveReview>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true, immutable: true },
  dispatchId: { type: Schema.Types.ObjectId, ref: "SmmLiveDispatch", required: true, immutable: true },
  claimToken: { type: String, required: true, maxlength: 100, immutable: true },
  proposedBy: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  decision: { type: String, enum: ["PROVIDER_ACCEPTED", "NO_UPSTREAM_ORDER"], required: true, immutable: true },
  evidenceRef: { type: String, required: true, maxlength: 160, immutable: true },
  evidenceDigest: { type: String, required: true, minlength: 64, maxlength: 64, immutable: true },
  upstreamOrderId: { type: String, default: null, maxlength: 100, immutable: true },
  state: { type: String, enum: ["PENDING", "APPROVED"], required: true, default: "PENDING" },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true, collection: "smm_live_reviews" })
schema.index({ orderId: 1 }, { unique: true })
schema.index({ state: 1, createdAt: -1 })
export const SmmLiveReview = registerModel<ISmmLiveReview>("SmmLiveReview", schema)

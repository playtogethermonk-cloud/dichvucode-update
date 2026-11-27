import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import type { LiveTerminalObservation, LiveTerminalStatus } from "@/lib/smm/live-terminal-settlement"

/** Once per paid live order: immutable supplier evidence, two-admin settlement. */
export interface ISmmLiveTerminalReview extends Document {
  createdAt: Date
  orderId: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  providerId: mongoose.Types.ObjectId
  observationId: mongoose.Types.ObjectId
  observationHash: string
  upstreamOrderId: string
  upstreamStatus: LiveTerminalObservation
  terminalStatus: LiveTerminalStatus
  chargedVnd: number
  refundVnd: number
  evidenceRef: string
  evidenceDigest: string
  proposedBy: mongoose.Types.ObjectId
  approvedBy?: mongoose.Types.ObjectId | null
  state: "PENDING" | "APPROVED"
  resolvedAt?: Date | null
}
const schema = new Schema<ISmmLiveTerminalReview>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true, immutable: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true, immutable: true },
  observationId: { type: Schema.Types.ObjectId, ref: "SmmProviderObservation", required: true, immutable: true },
  observationHash: { type: String, required: true, minlength: 64, maxlength: 64, immutable: true },
  upstreamOrderId: { type: String, required: true, maxlength: 100, immutable: true },
  upstreamStatus: { type: String, enum: ["COMPLETED", "PARTIAL", "CANCELED", "FAILED"], required: true, immutable: true },
  terminalStatus: { type: String, enum: ["COMPLETED", "PARTIAL", "CANCELED", "REJECTED"], required: true, immutable: true },
  chargedVnd: { type: Number, required: true, min: 1, immutable: true },
  refundVnd: { type: Number, required: true, min: 0, immutable: true },
  evidenceRef: { type: String, required: true, maxlength: 160, immutable: true },
  evidenceDigest: { type: String, required: true, minlength: 64, maxlength: 64, immutable: true },
  proposedBy: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  state: { type: String, enum: ["PENDING", "APPROVED"], required: true, default: "PENDING" },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true, collection: "smm_live_terminal_reviews" })
schema.index({ orderId: 1 }, { unique: true })
schema.index({ state: 1, createdAt: 1 })
export const SmmLiveTerminalReview = registerModel<ISmmLiveTerminalReview>("SmmLiveTerminalReview", schema)

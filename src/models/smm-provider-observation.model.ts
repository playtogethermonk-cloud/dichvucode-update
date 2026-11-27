import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import type { SmmUpstreamStatus, SmmReviewDecision } from "@/lib/smm/provider-status"

/** Append-on-change, sanitized provider observations. Not a settlement ledger. */
export interface ISmmProviderObservation extends Document {
  orderId: mongoose.Types.ObjectId
  providerId: mongoose.Types.ObjectId
  observationHash: string
  upstreamStatus: SmmUpstreamStatus
  startCount: number | null
  remains: number | null
  charge: string | null
  currency: string | null
  decision: SmmReviewDecision
  internalStatusAtObservation: string
  lastSeenAt: Date
}
const schema = new Schema<ISmmProviderObservation>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true },
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true },
  observationHash: { type: String, required: true, maxlength: 64 },
  upstreamStatus: { type: String, enum: ["PENDING", "PROCESSING", "COMPLETED", "PARTIAL", "CANCELED", "FAILED", "UNKNOWN"], required: true },
  startCount: { type: Number, default: null, min: 0 },
  remains: { type: Number, default: null, min: 0 },
  charge: { type: String, default: null, maxlength: 32 },
  currency: { type: String, default: null, maxlength: 3 },
  decision: { type: String, enum: ["TRACK", "REVIEW", "MATCHED"], required: true },
  internalStatusAtObservation: { type: String, required: true, maxlength: 32 },
  lastSeenAt: { type: Date, required: true },
}, { collection: "smm_provider_observations", timestamps: true })
schema.index({ orderId: 1, observationHash: 1 }, { unique: true })
schema.index({ orderId: 1, lastSeenAt: -1 })
export const SmmProviderObservation = registerModel<ISmmProviderObservation>("SmmProviderObservation", schema)

import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** A unique, immutable send intent per sandbox order. Never auto-retry UNKNOWN. */
export interface ISmmDispatchAttempt extends Document {
  orderId: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  providerId: mongoose.Types.ObjectId
  attemptToken: string
  phase: "PREPARED" | "ACCEPTED" | "REJECTED" | "UNKNOWN"
  resultRecordedAt?: Date
  /** Staging-only atomic one-shot worker claim. Never reset CLAIMED to PENDING. */
  workerState: "PENDING" | "CLAIMED" | "DONE" | "REVIEW_REQUIRED"
  workerClaimToken?: string | null
  workerClaimedAt?: Date | null
  workerFinalizedAt?: Date | null
  /** This iteration has NO supplier HTTP I/O; always false. */
  supplierRequestSent: boolean
}

const schema = new Schema<ISmmDispatchAttempt>({
  orderId: { type: Schema.Types.ObjectId, required: true, ref: "SmmOrder" },
  userId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
  providerId: { type: Schema.Types.ObjectId, required: true, ref: "SmmProvider" },
  attemptToken: { type: String, required: true, maxlength: 70 },
  phase: { type: String, enum: ["PREPARED", "ACCEPTED", "REJECTED", "UNKNOWN"], required: true },
  resultRecordedAt: { type: Date, default: null },
  workerState: { type: String, enum: ["PENDING", "CLAIMED", "DONE", "REVIEW_REQUIRED"], default: "PENDING", required: true },
  workerClaimToken: { type: String, default: null, maxlength: 70 },
  workerClaimedAt: { type: Date, default: null },
  workerFinalizedAt: { type: Date, default: null },
  supplierRequestSent: { type: Boolean, required: true, default: false, immutable: true },
}, { timestamps: true, collection: "smm_dispatch_attempts" })

schema.index({ orderId: 1 }, { unique: true })
schema.index({ attemptToken: 1 }, { unique: true })
schema.index({ workerState: 1, workerClaimedAt: 1 })
export const SmmDispatchAttempt = registerModel<ISmmDispatchAttempt>("SmmDispatchAttempt", schema)

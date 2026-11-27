import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** Isolated synthetic AFTERCARE intents; NEVER a provider submission. */
export interface ISmmAftercareQaAttempt extends Document {
  orderId: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  providerId: mongoose.Types.ObjectId
  kind: "CANCEL" | "REFILL"
  attemptToken: string
  phase: "PREPARED" | "ACCEPTED" | "REJECTED_BEFORE_SEND" | "UNKNOWN"
  reference?: string | null
  resultRecordedAt?: Date | null
  supplierRequestSent: boolean
}
const schema = new Schema<ISmmAftercareQaAttempt>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true },
  kind: { type: String, enum: ["CANCEL", "REFILL"], required: true },
  attemptToken: { type: String, required: true, maxlength: 70 },
  phase: { type: String, enum: ["PREPARED", "ACCEPTED", "REJECTED_BEFORE_SEND", "UNKNOWN"], required: true },
  reference: { type: String, maxlength: 32, default: null },
  resultRecordedAt: { type: Date, default: null },
  supplierRequestSent: { type: Boolean, required: true, immutable: true, default: false },
}, { collection: "smm_aftercare_qa_attempts", timestamps: true })
schema.index({ orderId: 1, kind: 1 }, { unique: true })
schema.index({ attemptToken: 1 }, { unique: true })
export const SmmAftercareQaAttempt = registerModel<ISmmAftercareQaAttempt>("SmmAftercareQaAttempt", schema)

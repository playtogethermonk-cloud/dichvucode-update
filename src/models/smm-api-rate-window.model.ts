import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Atomic MongoDB per-key minute budget, shared across multiple app instances. */
export interface ISmmApiRateWindow extends Document {
  keyId: mongoose.Types.ObjectId
  windowStart: Date
  count: number
  expiresAt: Date
}
const schema = new Schema<ISmmApiRateWindow>({
  keyId: { type: Schema.Types.ObjectId, ref: "SmmApiKey", required: true },
  windowStart: { type: Date, required: true },
  count: { type: Number, required: true, min: 0, default: 0 },
  expiresAt: { type: Date, required: true },
}, { collection: "smm_api_rate_windows", versionKey: false })
schema.index({ keyId: 1, windowStart: 1 }, { unique: true })
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export const SmmApiRateWindow = registerModel<ISmmApiRateWindow>("SmmApiRateWindow", schema)

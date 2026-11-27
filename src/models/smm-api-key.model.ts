import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Separate keys: legacy VNHOST ApiKey scopes (including '*') never authorize SMMv2. */
export interface ISmmApiKey extends Document {
  userId: mongoose.Types.ObjectId
  label: string
  prefix: string
  keyHash: string
  status: "active" | "revoked"
  expiresAt: Date
  lastUsedAt?: Date | null
  ipWhitelist: string[]
  rateLimitPerMin: number
  scopes: ("read" | "orders.write")[]
}
const schema = new Schema<ISmmApiKey>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  label: { type: String, trim: true, maxlength: 80, default: "SMM API" },
  prefix: { type: String, required: true, maxlength: 20, index: true },
  keyHash: { type: String, required: true, select: false, maxlength: 64 },
  status: { type: String, enum: ["active", "revoked"], default: "active" },
  expiresAt: { type: Date, required: true },
  lastUsedAt: { type: Date, default: null },
  ipWhitelist: { type: [String], default: [] },
  rateLimitPerMin: { type: Number, min: 1, max: 600, default: 60 },
  scopes: { type: [String], enum: ["read", "orders.write"], default: ["read"] },
}, { timestamps: true, collection: "smm_api_keys" })
schema.index({ prefix: 1, status: 1 })
export const SmmApiKey = registerModel<ISmmApiKey>("SmmApiKey", schema)

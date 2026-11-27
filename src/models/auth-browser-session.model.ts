import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Optional X05 registry; never persist a plaintext bearer/JWT or raw user-agent/IP. */
export interface IAuthBrowserSession extends Document {
  userId: mongoose.Types.ObjectId
  tokenDigest: string
  deviceLabel: string
  expiresAt: Date
  revokedAt: Date | null
  createdAt: Date
}
const schema = new Schema<IAuthBrowserSession>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  tokenDigest: { type: String, required: true, minlength: 64, maxlength: 64, select: false },
  deviceLabel: { type: String, required: true, maxlength: 50 },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
}, { timestamps: true, collection: "auth_browser_sessions" })
schema.index({ tokenDigest: 1 }, { unique: true })
schema.index({ userId: 1, expiresAt: -1 })
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export const AuthBrowserSession = registerModel<IAuthBrowserSession>("AuthBrowserSession", schema)

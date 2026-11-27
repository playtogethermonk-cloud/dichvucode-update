import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export interface IVpsProviderRateLimit extends Document {
  userId: Schema.Types.ObjectId | string
  failures: number
  windowStartedAt: Date
  blockedUntil: Date | null
  lastProviderErrorFingerprint: string | null
  lastProviderErrorNotifiedAt: Date | null
}
const schema = new Schema<IVpsProviderRateLimit>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  failures: { type: Number, default: 0 },
  windowStartedAt: { type: Date, default: Date.now },
  blockedUntil: { type: Date, default: null, index: true },
  lastProviderErrorFingerprint: { type: String, default: null },
  lastProviderErrorNotifiedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false, collection: "vps_provider_rate_limits" })
export const VpsProviderRateLimit = registerModel<IVpsProviderRateLimit>("VpsProviderRateLimit", schema)

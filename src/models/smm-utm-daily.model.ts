import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface ISmmUtmDaily extends Document {
  day: string; source: string; medium: string; campaign: string
  visits: number; expiresAt: Date
}
const schema = new Schema<ISmmUtmDaily>({
  day: { type: String, required: true, maxlength: 10 },
  source: { type: String, required: true, maxlength: 60 },
  medium: { type: String, required: true, maxlength: 60 },
  campaign: { type: String, required: true, maxlength: 60 },
  visits: { type: Number, required: true, min: 0, default: 0 },
  expiresAt: { type: Date, required: true },
}, { timestamps: true, collection: "smm_utm_daily" })
schema.index({ day: 1, source: 1, medium: 1, campaign: 1 }, { unique: true })
// Automatic deletion after 90 days. Does not affect orders, wallet, audit evidence or user accounts.
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export const SmmUtmDaily = registerModel<ISmmUtmDaily>("SmmUtmDaily", schema)

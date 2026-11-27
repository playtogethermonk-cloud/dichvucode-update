import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** A dedicated preference, opt-in OFF until a user explicitly enables it. */
export interface ISmmNotificationPreference extends Document {
  userId: mongoose.Types.ObjectId
  emailEnabled: boolean
  telegramEnabled: boolean
}
const schema = new Schema<ISmmNotificationPreference>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  emailEnabled: { type: Boolean, default: false },
  telegramEnabled: { type: Boolean, default: false },
}, { timestamps: true, collection: "smm_notification_preferences" })
schema.index({ userId: 1 }, { unique: true })
export const SmmNotificationPreference = registerModel<ISmmNotificationPreference>("SmmNotificationPreference", schema)

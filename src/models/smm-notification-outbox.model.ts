import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { SMM_NOTIFIABLE_STATUSES, type SmmNotifiableStatus,
  type SmmNotificationChannel } from "@/lib/smm/notifications"

/** One immutable, idempotent notification per order-status event and channel. */
export interface ISmmNotificationOutbox extends Document {
  orderId: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  eventId: string
  eventStatus: SmmNotifiableStatus
  channel: SmmNotificationChannel
  state: "PENDING" | "SENDING" | "SENT" | "NEEDS_REVIEW" | "SUPPRESSED"
  claimedAt?: Date | null
  finishedAt?: Date | null
  /** Safe error code only; never store SMTP/Telegram raw responses. */
  outcomeCode?: string | null
}
const schema = new Schema<ISmmNotificationOutbox>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  eventId: { type: String, required: true, maxlength: 100 },
  eventStatus: { type: String, enum: SMM_NOTIFIABLE_STATUSES, required: true },
  channel: { type: String, enum: ["email", "telegram"], required: true },
  state: { type: String, enum: ["PENDING", "SENDING", "SENT", "NEEDS_REVIEW", "SUPPRESSED"], default: "PENDING" },
  claimedAt: { type: Date, default: null },
  finishedAt: { type: Date, default: null },
  outcomeCode: { type: String, maxlength: 40, default: null },
}, { timestamps: true, collection: "smm_notification_outbox" })
schema.index({ orderId: 1, eventId: 1, channel: 1 }, { unique: true })
schema.index({ state: 1, createdAt: 1 })
export const SmmNotificationOutbox = registerModel<ISmmNotificationOutbox>("SmmNotificationOutbox", schema)

import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const API_WEBHOOK_EVENTS = [
  "hosting.order.created", "hosting.created", "hosting.renewed", "hosting.cancelled",
  "vps.order.created", "vps.created", "vps.renewed", "vps.cancelled",
  "webhook.test",
] as const
export type ApiWebhookEvent = (typeof API_WEBHOOK_EVENTS)[number]

export interface IApiWebhook extends Document {
  userId: Schema.Types.ObjectId
  url: string
  secretEnc: string
  events: string[]
  status: "active" | "disabled" | "revoked"
  lastDeliveredAt: Date | null
  createdAt: Date
  updatedAt: Date
}
const apiWebhookSchema = new Schema<IApiWebhook>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  url: { type: String, required: true, trim: true, maxlength: 2048 },
  secretEnc: { type: String, required: true, select: false },
  events: { type: [String], default: [] },
  status: { type: String, enum: ["active", "disabled", "revoked"], default: "active", index: true },
  lastDeliveredAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false, collection: "api_webhooks" })
apiWebhookSchema.index({ userId: 1, createdAt: -1 })
export const ApiWebhook = registerModel<IApiWebhook>("ApiWebhook", apiWebhookSchema)

export interface IApiWebhookDelivery extends Document {
  userId: Schema.Types.ObjectId
  webhookId: Schema.Types.ObjectId
  eventId: string
  eventType: string
  payload: Record<string, unknown>
  status: "pending" | "retry" | "delivered" | "failed" | "processing"
  attempts: number
  maxAttempts: number
  nextAttemptAt: Date
  leaseUntil: Date | null
  lastHttpStatus: number | null
  lastError: string | null
  responseSnippet: string | null
  deliveredAt: Date | null
  createdAt: Date
  updatedAt: Date
}
const apiWebhookDeliverySchema = new Schema<IApiWebhookDelivery>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  webhookId: { type: Schema.Types.ObjectId, ref: "ApiWebhook", required: true },
  eventId: { type: String, required: true, maxlength: 180 },
  eventType: { type: String, required: true, maxlength: 100 },
  payload: { type: Schema.Types.Mixed, required: true },
  status: { type: String, enum: ["pending", "retry", "delivered", "failed", "processing"], default: "pending", index: true },
  attempts: { type: Number, default: 0, min: 0 },
  maxAttempts: { type: Number, default: 8, min: 1, max: 8 },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  leaseUntil: { type: Date, default: null },
  lastHttpStatus: { type: Number, default: null },
  lastError: { type: String, default: null, maxlength: 1000 },
  responseSnippet: { type: String, default: null, maxlength: 1000 },
  deliveredAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false, collection: "api_webhook_deliveries" })
apiWebhookDeliverySchema.index({ webhookId: 1, eventId: 1 }, { unique: true })
apiWebhookDeliverySchema.index({ status: 1, nextAttemptAt: 1, leaseUntil: 1 })
apiWebhookDeliverySchema.index({ userId: 1, createdAt: -1 })
export const ApiWebhookDelivery = registerModel<IApiWebhookDelivery>("ApiWebhookDelivery", apiWebhookDeliverySchema)


export interface IApiWebhookEventOutbox extends Document {
  userId: Schema.Types.ObjectId
  eventId: string
  eventType: string
  data: Record<string, unknown>
  status: "pending" | "processing" | "dispatched" | "failed"
  attempts: number
  maxAttempts: number
  nextAttemptAt: Date
  leaseUntil: Date | null
  lastError: string | null
  dispatchedAt: Date | null
  createdAt: Date
  updatedAt: Date
}
const apiWebhookEventOutboxSchema = new Schema<IApiWebhookEventOutbox>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  eventId: { type: String, required: true, maxlength: 180 },
  eventType: { type: String, required: true, maxlength: 100 },
  data: { type: Schema.Types.Mixed, required: true },
  status: { type: String, enum: ["pending", "processing", "dispatched", "failed"], default: "pending", index: true },
  attempts: { type: Number, default: 0, min: 0 },
  maxAttempts: { type: Number, default: 8, min: 1, max: 8 },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  leaseUntil: { type: Date, default: null },
  lastError: { type: String, default: null, maxlength: 1000 },
  dispatchedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false, collection: "api_webhook_event_outbox" })
apiWebhookEventOutboxSchema.index({ userId: 1, eventId: 1 }, { unique: true })
apiWebhookEventOutboxSchema.index({ status: 1, nextAttemptAt: 1, leaseUntil: 1 })
export const ApiWebhookEventOutbox = registerModel<IApiWebhookEventOutbox>("ApiWebhookEventOutbox", apiWebhookEventOutboxSchema)

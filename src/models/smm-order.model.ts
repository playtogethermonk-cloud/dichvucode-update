import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** SMM orders; sandbox QA ledger transactions are not production checkout. */
export const SMM_ORDER_STATES = ["DRAFT", "RESERVED", "SUBMITTING", "UNKNOWN_UPSTREAM", "PROCESSING", "PARTIAL", "COMPLETED", "CANCELED", "REJECTED"] as const
export interface ISmmOrder extends Document {
  userId: mongoose.Types.ObjectId
  tenantId?: mongoose.Types.ObjectId | null
  providerId: mongoose.Types.ObjectId
  serviceId: mongoose.Types.ObjectId
  upstreamOrderId?: string
  clientIdempotencyKey: string
  targetLink: string
  quantity: number
  /** Price held before sandbox capture; never recompute on retry. */
  reservedVnd: number
  requestFingerprint?: string
  qaSandbox: boolean
  pricingSnapshot?: {
    tier: "STANDARD" | "VIP" | "CTV" | "AGENCY"
    markupBps: number
    fxVndPerCurrency: string
    ratePerThousand: string
  }
  chargedVnd: number
  refundedVnd: number
  status: typeof SMM_ORDER_STATES[number]
  pollLeaseUntil?: Date | null
  lastProviderPollAt?: Date | null
  lastProviderStatus?: string | null
  nextProviderPollAt?: Date | null
  pollFailureCount?: number
  pollPausedForReview?: boolean
}
const schema = new Schema<ISmmOrder>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tenantId: { type: Schema.Types.ObjectId, ref: "SmmTenant", default: null, index: true },
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true },
  serviceId: { type: Schema.Types.ObjectId, ref: "SmmService", required: true },
  upstreamOrderId: { type: String, maxlength: 100 },
  clientIdempotencyKey: { type: String, required: true, maxlength: 100 },
  targetLink: { type: String, required: true, maxlength: 2048 },
  quantity: { type: Number, required: true, min: 1 },
  reservedVnd: { type: Number, min: 0, default: 0 },
  requestFingerprint: { type: String, maxlength: 64 },
  qaSandbox: { type: Boolean, default: false, index: true },
  pricingSnapshot: {
    tier: { type: String, enum: ["STANDARD", "VIP", "CTV", "AGENCY"] },
    markupBps: { type: Number, min: 0 },
    fxVndPerCurrency: { type: String, maxlength: 32 },
    ratePerThousand: { type: String, maxlength: 32 },
  },
  chargedVnd: { type: Number, min: 0, default: 0 },
  refundedVnd: { type: Number, min: 0, default: 0 },
  status: { type: String, enum: SMM_ORDER_STATES, default: "DRAFT", index: true },
  pollLeaseUntil: { type: Date, default: null },
  lastProviderPollAt: { type: Date, default: null },
  lastProviderStatus: { type: String, default: null, maxlength: 32 },
  nextProviderPollAt: { type: Date, default: null },
  pollFailureCount: { type: Number, default: 0, min: 0, max: 20 },
  pollPausedForReview: { type: Boolean, default: false },
}, { timestamps: true, collection: "smm_orders" })
schema.index({ userId: 1, clientIdempotencyKey: 1 }, { unique: true })
schema.index({ qaSandbox: 1, pollPausedForReview: 1, nextProviderPollAt: 1 })
schema.index({ providerId: 1, upstreamOrderId: 1 }, { unique: true, partialFilterExpression: { upstreamOrderId: { $type: "string" } } })
export const SmmOrder = registerModel<ISmmOrder>("SmmOrder", schema)

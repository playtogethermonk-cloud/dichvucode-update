import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** Production outbox. A CLAIMED attempt is NEVER automatically replayed after a crash/timeout. */
export interface ISmmLiveDispatch extends Document {
  createdAt: Date
  updatedAt: Date
  orderId: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  providerId: mongoose.Types.ObjectId
  externalServiceId: string
  state: "PENDING" | "CLAIMED" | "UPSTREAM_ACCEPTED" | "UNKNOWN" | "SETTLED" | "RESOLVED_NO_ORDER" | "QUARANTINED" | "CANCELED_UNSENT"
  claimToken?: string | null
  claimedAt?: Date | null
  /** Scheduler fence: worker MUST never claim before the committed UTC due time. */
  notBefore?: Date | null
  upstreamOrderId?: string | null
  unknownReason?: "PANEL_ERROR" | "AMBIGUOUS_RESPONSE" | "TRANSPORT_FAILURE" | null
  quarantineReason?: "INVALID_ORDER" | "INVALID_WALLET_LEDGER" | null
  settledAt?: Date | null
}
const schema = new Schema<ISmmLiveDispatch>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true },
  externalServiceId: { type: String, required: true, maxlength: 80, immutable: true },
  state: { type: String, enum: ["PENDING", "CLAIMED", "UPSTREAM_ACCEPTED", "UNKNOWN", "SETTLED", "RESOLVED_NO_ORDER", "QUARANTINED", "CANCELED_UNSENT"], default: "PENDING", required: true },
  claimToken: { type: String, maxlength: 100, default: null },
  claimedAt: { type: Date, default: null },
  notBefore: { type: Date, default: null },
  upstreamOrderId: { type: String, maxlength: 100, default: null },
  unknownReason: { type: String, enum: ["PANEL_ERROR", "AMBIGUOUS_RESPONSE", "TRANSPORT_FAILURE"], default: undefined },
  quarantineReason: { type: String, enum: ["INVALID_ORDER", "INVALID_WALLET_LEDGER"], default: undefined },
  settledAt: { type: Date, default: null },
}, { timestamps: true, collection: "smm_live_dispatches" })
schema.index({ orderId: 1 }, { unique: true })
schema.index({ state: 1, notBefore: 1, createdAt: 1 })
export const SmmLiveDispatch = registerModel<ISmmLiveDispatch>("SmmLiveDispatch", schema)

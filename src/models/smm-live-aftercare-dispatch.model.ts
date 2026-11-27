import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** One durable, immutable provider-side CANCEL/REFILL attempt per approved request.
 * CLAIMED and UNKNOWN are never retried by the worker. No wallet mutations here.
 */
export interface ISmmLiveAftercareDispatch extends Document {
  createdAt: Date
  requestId: mongoose.Types.ObjectId
  orderId: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  providerId: mongoose.Types.ObjectId
  kind: "CANCEL" | "REFILL"
  upstreamOrderId: string
  payloadHash: string
  state: "PENDING" | "CLAIMED" | "ACKNOWLEDGED" | "UNKNOWN"
  claimToken?: string | null
  claimedAt?: Date | null
  supplierTicket?: string | null
  resolvedAt?: Date | null
}
const schema = new Schema<ISmmLiveAftercareDispatch>({
  requestId: { type: Schema.Types.ObjectId, ref: "SmmAftercareRequest", required: true, immutable: true },
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true, immutable: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true, immutable: true },
  kind: { type: String, enum: ["CANCEL", "REFILL"], required: true, immutable: true },
  upstreamOrderId: { type: String, required: true, maxlength: 100, immutable: true },
  payloadHash: { type: String, required: true, minlength: 64, maxlength: 64, immutable: true },
  state: { type: String, enum: ["PENDING", "CLAIMED", "ACKNOWLEDGED", "UNKNOWN"], required: true, default: "PENDING" },
  claimToken: { type: String, maxlength: 100, default: null },
  claimedAt: { type: Date, default: null },
  supplierTicket: { type: String, maxlength: 100, default: null },
  resolvedAt: { type: Date, default: null },
}, { collection: "smm_live_aftercare_dispatches", timestamps: true })
schema.index({ requestId: 1 }, { unique: true })
// Conservative initial rollout: one outbound CANCEL and one REFILL per order.
schema.index({ orderId: 1, kind: 1 }, { unique: true })
schema.index({ state: 1, createdAt: 1 })
export const SmmLiveAftercareDispatch = registerModel<ISmmLiveAftercareDispatch>("SmmLiveAftercareDispatch", schema)

import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Immutable business-key journal used by staging QA; production finance remains disabled. */
export interface ISmmWalletOperation extends Document {
  businessKey: string
  orderId: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  kind: "RESERVE" | "CAPTURE" | "RELEASE" | "REFUND"
  amountVnd: number
  status: "PENDING" | "APPLIED" | "RECONCILE" | "FAILED"
}
const schema = new Schema<ISmmWalletOperation>({
  businessKey: { type: String, required: true, unique: true, maxlength: 180 },
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  kind: { type: String, enum: ["RESERVE", "CAPTURE", "RELEASE", "REFUND"], required: true },
  amountVnd: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["PENDING", "APPLIED", "RECONCILE", "FAILED"], default: "PENDING" },
}, { timestamps: true, collection: "smm_wallet_operations" })
schema.index({ orderId: 1, kind: 1 })
export const SmmWalletOperation = registerModel<ISmmWalletOperation>("SmmWalletOperation", schema)

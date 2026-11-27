import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { SMM_CUSTOMER_TIERS, type SmmCustomerTier as SmmCustomerTierType } from "@/lib/smm/pricing"
/** SMM tier is independent from VNHOST rewards / user role. */
export interface ISmmCustomerTier extends Document {
  userId: mongoose.Types.ObjectId
  tier: SmmCustomerTierType
  updatedBy: mongoose.Types.ObjectId
}
const schema = new Schema<ISmmCustomerTier>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  tier: { type: String, enum: SMM_CUSTOMER_TIERS, required: true, default: "STANDARD" },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true, collection: "smm_customer_tiers" })
schema.index({ userId: 1 }, { unique: true })
export const SmmCustomerTier = registerModel<ISmmCustomerTier>("SmmCustomerTier", schema)

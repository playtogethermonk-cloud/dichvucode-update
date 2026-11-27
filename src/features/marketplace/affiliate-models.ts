import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Immutable records paid into VNHost's existing referral wallet upon FINAL settlement. */
export interface IMarketAffiliateCredit extends Document {
  orderId: Types.ObjectId; referrerId: Types.ObjectId; buyerId: Types.ObjectId
  sourceFee: number; commission: number; createdAt: Date
}
const schema = new Schema<IMarketAffiliateCredit>({
  orderId: { type: Schema.Types.ObjectId, ref: "MarketplaceOrder", required: true, unique: true },
  referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  sourceFee: { type: Number, required: true, min: 1 },
  commission: { type: Number, required: true, min: 1 },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false })
schema.index({ referrerId: 1, createdAt: -1 })
export const MarketAffiliateCredit = registerModel<IMarketAffiliateCredit>("MarketplaceAffiliateCredit", schema)

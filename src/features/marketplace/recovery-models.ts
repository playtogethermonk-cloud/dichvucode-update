import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Admin-reviewed refund AFTER Seller settlement.
 * Buyer funds are credited ONLY when the Seller's proportional portion has been
 * collected from available/future settlement proceeds. Never make Seller available negative.
 */
export interface IMarketPostSettlementClaim extends Document {
  orderId: Types.ObjectId
  storeId: Types.ObjectId
  sellerId: Types.ObjectId
  buyerId: Types.ObjectId
  approvedBy: Types.ObjectId
  refundAmount: number
  sellerShare: number
  platformShare: number
  collectedSeller: number
  reason: string
  status: "PENDING_RECOVERY" | "REFUNDED" | "CANCELLED"
  refundedAt?: Date
  cancelledAt?: Date
  cancelledBy?: Types.ObjectId
  cancelledReason?: string
  createdAt: Date
}
const schema = new Schema<IMarketPostSettlementClaim>({
  orderId: { type: Schema.Types.ObjectId, required: true, unique: true, ref: "MarketplaceOrder" },
  storeId: { type: Schema.Types.ObjectId, required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, required: true, index: true },
  buyerId: { type: Schema.Types.ObjectId, required: true, index: true },
  approvedBy: { type: Schema.Types.ObjectId, required: true, ref: "User" },
  refundAmount: { type: Number, required: true, min: 1000 },
  sellerShare: { type: Number, required: true, min: 1 },
  platformShare: { type: Number, required: true, min: 0 },
  collectedSeller: { type: Number, required: true, default: 0, min: 0 },
  reason: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ["PENDING_RECOVERY", "REFUNDED", "CANCELLED"], default: "PENDING_RECOVERY", index: true },
  refundedAt: Date,
  cancelledAt: Date,
  cancelledBy: Schema.Types.ObjectId,
  cancelledReason: { type: String, maxlength: 1000 },
}, { timestamps: true, versionKey: false })
schema.index({ storeId: 1, status: 1, createdAt: 1 })
export const MarketPostSettlementClaim = registerModel<IMarketPostSettlementClaim>("MarketplacePostSettlementClaim", schema)

import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface IMarketReview extends Document {
  orderId: Types.ObjectId; buyerId: Types.ObjectId; storeId: Types.ObjectId; productId: Types.ObjectId
  stars: number; comment: string; hidden: boolean; sellerReply?: string; repliedAt?: Date; repliedBy?: Types.ObjectId; createdAt: Date
}
const review = new Schema<IMarketReview>({
  orderId: { type: Schema.Types.ObjectId, required: true, unique: true },
  buyerId: { type: Schema.Types.ObjectId, required: true },
  storeId: { type: Schema.Types.ObjectId, required: true },
  productId: { type: Schema.Types.ObjectId, required: true },
  stars: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, required: true, maxlength: 1500 },
  hidden: { type: Boolean, default: false },
  sellerReply: { type: String, default: "", maxlength: 1200 },
  repliedAt: Date, repliedBy: Schema.Types.ObjectId,
}, { timestamps: true, versionKey: false })
review.index({ storeId: 1, hidden: 1, createdAt: -1 })
export const MarketReview = registerModel<IMarketReview>("MarketplaceReview", review)
export interface IMarketReport extends Document {
  reporterId: Types.ObjectId; productId?: Types.ObjectId; storeId: Types.ObjectId
  reason: string; status: "OPEN"|"RESOLVED"|"DISMISSED"; adminNote: string; reviewedBy?: Types.ObjectId; createdAt: Date
}
const report = new Schema<IMarketReport>({
  reporterId: { type: Schema.Types.ObjectId, required: true, index: true },
  productId: Schema.Types.ObjectId,
  storeId: { type: Schema.Types.ObjectId, required: true },
  reason: { type: String, required: true, maxlength: 1500 },
  status: { type: String, enum: ["OPEN", "RESOLVED", "DISMISSED"], default: "OPEN", index: true },
  adminNote: { type: String, default: "", maxlength: 1000 }, reviewedBy: Schema.Types.ObjectId,
}, { timestamps: true, versionKey: false })
report.index({ reporterId: 1, createdAt: -1 })
report.index({ storeId: 1, status: 1 })
export const MarketReport = registerModel<IMarketReport>("MarketplaceReport", report)

export interface IMarketReviewFlag extends Document {
  reviewId: Types.ObjectId; reporterId: Types.ObjectId; storeId: Types.ObjectId
  reason: string; status: "OPEN" | "DISMISSED" | "HIDDEN"; createdAt: Date
}
const reviewFlagSchema = new Schema<IMarketReviewFlag>({
  reviewId: { type: Schema.Types.ObjectId, ref: "MarketplaceReview", required: true },
  reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  storeId: { type: Schema.Types.ObjectId, ref: "MarketplaceStore", required: true },
  reason: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ["OPEN", "DISMISSED", "HIDDEN"], default: "OPEN" },
}, { timestamps: true, versionKey: false })
reviewFlagSchema.index({ reviewId: 1, reporterId: 1 }, { unique: true })
reviewFlagSchema.index({ status: 1, createdAt: -1 })
export const MarketReviewFlag = registerModel<IMarketReviewFlag>("MarketplaceReviewFlag", reviewFlagSchema)

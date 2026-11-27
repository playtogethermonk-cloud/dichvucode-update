import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface IMarketRankingConfig extends Document {
  key: string
  minimumOrderVnd: number
  minimumBuyerAgeDays: number
  lastBuiltAt?: Date
  leaseUntil?: Date
}
const settings = new Schema<IMarketRankingConfig>({ key: { type: String, default: "global", unique: true },
  minimumOrderVnd: { type: Number, min: 1000, max: 100000000, default: 10000 }, minimumBuyerAgeDays: { type: Number, min: 0, max: 90,
  default: 7 }, lastBuiltAt: Date, leaseUntil: Date }, { timestamps: true, versionKey: false })
export const MarketRankingConfig = registerModel<IMarketRankingConfig>("MarketplaceRankingConfig", settings)
const score = new Schema({ productId: { type: Schema.Types.ObjectId, ref: "MarketplaceProduct", required: true, unique: true },
  storeId: { type: Schema.Types.ObjectId, required: true, index: true }, score: { type: Number, default: 0, min: 0 },
  uniqueBuyers: { type: Number, default: 0, min: 0 }, completedOrders: { type: Number, default: 0, min: 0 }, computedAt: { type: Date,
  default: Date.now } }, { versionKey: false })
score.index({ score: -1, computedAt: -1 })
export const MarketProductRanking = registerModel("MarketplaceProductRanking", score)

import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Seller-curated cross-product grouping; each item is a REAL product,
 * checked/charged via the existing atomic shopping cart, never bypassing stock.
 * No pretend discount or synthetic bundle inventory is recorded.
 */
export interface IMarketBundle extends Document {
  storeId: Types.ObjectId; sellerId: Types.ObjectId; name: string; description: string
  productIds: Types.ObjectId[]; active: boolean; discountPercent?: number; maxUses?:number; usedCount?:number; createdAt: Date
}
const schema = new Schema<IMarketBundle>({
  storeId: { type: Schema.Types.ObjectId, required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, required: true },
  name: { type: String, required: true, maxlength: 120 },
  description: { type: String, default: "", maxlength: 600 },
  productIds: { type: [Schema.Types.ObjectId], required: true, validate: { validator: (a: Types.ObjectId[]) => a.length >= 2 && a.length <= 5 } },
  active: { type: Boolean, default: true, index: true },
  discountPercent:{type:Number,default:0,min:0,max:20},
  maxUses:{type:Number,default:10000,min:1,max:10000},
  usedCount:{type:Number,default:0,min:0},
}, { timestamps: true, versionKey: false })
schema.index({ storeId: 1, active: 1, createdAt: -1 })
export const MarketBundle = registerModel<IMarketBundle>("MarketplaceBundle", schema)

export interface IMarketBundleRedemption extends Document {
  bundleId: Types.ObjectId; buyerId: Types.ObjectId; cartGroupId: Types.ObjectId; discount: number
}
const redemptionSchema=new Schema<IMarketBundleRedemption>({
  bundleId:{type:Schema.Types.ObjectId,required:true},
  buyerId:{type:Schema.Types.ObjectId,required:true},
  cartGroupId:{type:Schema.Types.ObjectId,required:true},
  discount:{type:Number,min:1,required:true},
},{timestamps:true,versionKey:false})
redemptionSchema.index({bundleId:1,buyerId:1},{unique:true})
redemptionSchema.index({cartGroupId:1},{unique:true})
export const MarketBundleRedemption=registerModel<IMarketBundleRedemption>("MarketplaceBundleRedemption",redemptionSchema)

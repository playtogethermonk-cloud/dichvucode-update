/** Privacy-minimal, authenticated product view dedupe (one viewer/product/day).
 * Does not record IP addresses, browser fingerprints or unconsented anonymous activity.
 */
import { Schema, type Types, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface IMarketProductView extends Document {
  storeId: Types.ObjectId; productId: Types.ObjectId; viewerId: Types.ObjectId; day: string; createdAt: Date
}
const schema = new Schema<IMarketProductView>({
  storeId: {type:Schema.Types.ObjectId,required:true,index:true},
  productId: {type:Schema.Types.ObjectId,required:true,index:true},
  viewerId: {type:Schema.Types.ObjectId,required:true},
  day: {type:String,required:true},
  createdAt: {type:Date,default:Date.now,expires:90*86400},
}, {versionKey:false})
schema.index({productId:1,viewerId:1,day:1},{unique:true})
schema.index({storeId:1,createdAt:-1})
export const MarketProductView = registerModel<IMarketProductView>("MarketplaceProductView",schema)

/** First-party, privacy-minimal promotion and funnel accounting.
 * Only authenticated, non-owner user actions are considered billable.
 * A unique viewer/campaign/day/action key limits repeat charges.
 */
import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"

export interface IMarketAdEvent extends Document {
  promotionId: Types.ObjectId; storeId: Types.ObjectId; productId: Types.ObjectId
  viewerId: Types.ObjectId; kind: "IMPRESSION" | "CLICK"; day: string
  billedVnd: number; createdAt: Date
}
const eventSchema=new Schema<IMarketAdEvent>({
  promotionId:{type:Schema.Types.ObjectId,required:true,index:true},
  storeId:{type:Schema.Types.ObjectId,required:true,index:true},
  productId:{type:Schema.Types.ObjectId,required:true},
  viewerId:{type:Schema.Types.ObjectId,required:true},
  kind:{type:String,enum:["IMPRESSION","CLICK"],required:true},
  day:{type:String,required:true,match:/^\d{4}-\d\d-\d\d$/},
  billedVnd:{type:Number,default:0,min:0},
  createdAt:{type:Date,default:Date.now,expires:180*86400},
},{versionKey:false})
eventSchema.index({promotionId:1,viewerId:1,day:1,kind:1},{unique:true})
eventSchema.index({storeId:1,createdAt:-1})
eventSchema.index({viewerId:1,productId:1,kind:1,createdAt:-1})
export const MarketAdEvent=registerModel<IMarketAdEvent>("MarketplaceAdEvent",eventSchema)

export interface IMarketAdConversion extends Document {
  orderId:Types.ObjectId; promotionId:Types.ObjectId; storeId:Types.ObjectId
  productId:Types.ObjectId; buyerId:Types.ObjectId; orderTotal:number; createdAt:Date
}
const conversionSchema=new Schema<IMarketAdConversion>({
  orderId:{type:Schema.Types.ObjectId,required:true,unique:true},
  promotionId:{type:Schema.Types.ObjectId,required:true,index:true},
  storeId:{type:Schema.Types.ObjectId,required:true,index:true},
  productId:{type:Schema.Types.ObjectId,required:true},
  buyerId:{type:Schema.Types.ObjectId,required:true},
  orderTotal:{type:Number,required:true,min:0},
},{timestamps:{createdAt:true,updatedAt:false},versionKey:false})
conversionSchema.index({promotionId:1,createdAt:-1})
export const MarketAdConversion=registerModel<IMarketAdConversion>("MarketplaceAdConversion",conversionSchema)

export interface IMarketFunnelEvent extends Document {
  productId:Types.ObjectId; storeId:Types.ObjectId; viewerId:Types.ObjectId
  day:string; kind:"CART_ADD"|"CHECKOUT_START"; createdAt:Date
}
const funnelSchema=new Schema<IMarketFunnelEvent>({
  productId:{type:Schema.Types.ObjectId,required:true,index:true},
  storeId:{type:Schema.Types.ObjectId,required:true,index:true},
  viewerId:{type:Schema.Types.ObjectId,required:true},
  day:{type:String,required:true},
  kind:{type:String,enum:["CART_ADD","CHECKOUT_START"],required:true},
  createdAt:{type:Date,default:Date.now,expires:90*86400},
},{versionKey:false})
funnelSchema.index({productId:1,viewerId:1,day:1,kind:1},{unique:true})
funnelSchema.index({storeId:1,createdAt:-1})
export const MarketFunnelEvent=registerModel<IMarketFunnelEvent>("MarketplaceFunnelEvent",funnelSchema)

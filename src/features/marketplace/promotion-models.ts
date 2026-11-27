/** Sponsored placements (flat/CPC/CPM) and Premium with manual bank verification by Admin.
 * No automatic wallet debit, no withdrawal, no payment gateway, no trust badge.
 */
import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"

export interface IMarketPromotionRates extends Document {
  key: string; sponsoredDayPrice: number; premiumDayPrice: number
  cpcPrice: number; cpmPrice: number; updatedBy?: Types.ObjectId; updatedAt: Date
}
const ratesSchema = new Schema<IMarketPromotionRates>({
  key: {type:String,unique:true,default:"global"},
  sponsoredDayPrice:{type:Number,min:1000,max:10000000,required:true},
  premiumDayPrice:{type:Number,min:1000,max:10000000,required:true},
  cpcPrice:{type:Number,min:10,max:50000,default:500},
  cpmPrice:{type:Number,min:1000,max:1000000,default:20000},
  updatedBy:{type:Schema.Types.ObjectId,ref:"User"},
},{timestamps:true,versionKey:false})
export const MarketPromotionRates = registerModel<IMarketPromotionRates>("MarketplacePromotionRates",ratesSchema)

export interface IMarketPromotionRequest extends Document {
  storeId: Types.ObjectId; sellerId: Types.ObjectId; productId?: Types.ObjectId
  type:"SPONSORED_PRODUCT"|"SELLER_PREMIUM"
  days:number; unitDayPrice:number; amount:number; status:"REQUESTED"|"ACTIVE"|"RENEWED"|"EXHAUSTED"|"REJECTED"|"CANCELLED"|"EXPIRED"
  sellerPaymentReference: string; adminBankReference: string; adminNote:string
  billingMode:"FLAT_DAY"|"CPC"|"CPM"; unitEventPrice:number; spentVnd:number; impressions:number; clicks:number
  dailyBudgetVnd:number; dailySpentVnd:number; dailySpentDay:string
  renewedFromId?:Types.ObjectId; refundStatus:"NONE"|"REQUESTED"|"REJECTED"|"PAID"
  refundReason:string; refundAmount:number; refundBankReference?:string; refundRequestedAt?:Date; refundReviewedBy?:Types.ObjectId; refundReviewedAt?:Date
  reviewedBy?:Types.ObjectId; reviewedAt?:Date; startsAt?:Date; endsAt?:Date
  createdAt:Date; updatedAt:Date
}
const requestSchema=new Schema<IMarketPromotionRequest>({
  storeId:{type:Schema.Types.ObjectId,ref:"MarketplaceStore",required:true,index:true},
  sellerId:{type:Schema.Types.ObjectId,ref:"User",required:true},
  productId:{type:Schema.Types.ObjectId,ref:"MarketplaceProduct"},
  type:{type:String,required:true,enum:["SPONSORED_PRODUCT","SELLER_PREMIUM"]},
  days:{type:Number,required:true,min:1,max:30},
  unitDayPrice:{type:Number,required:true,min:1000,max:10000000},
  amount:{type:Number,required:true,min:1000,max:300000000},
  status:{type:String,required:true,enum:["REQUESTED","ACTIVE","RENEWED","EXHAUSTED","REJECTED","CANCELLED","EXPIRED"],default:"REQUESTED",index:true},
  billingMode:{type:String,enum:["FLAT_DAY","CPC","CPM"],default:"FLAT_DAY"},
  unitEventPrice:{type:Number,default:0,min:0,max:1000000},
  spentVnd:{type:Number,default:0,min:0},
  dailyBudgetVnd:{type:Number,default:0,min:0,max:100000000},
  dailySpentVnd:{type:Number,default:0,min:0},
  dailySpentDay:{type:String,default:""},
  impressions:{type:Number,default:0,min:0},
  clicks:{type:Number,default:0,min:0},
  renewedFromId:{type:Schema.Types.ObjectId,ref:"MarketplacePromotionRequest"},
  refundStatus:{type:String,enum:["NONE","REQUESTED","REJECTED","PAID"],default:"NONE"},
  refundReason:{type:String,default:"",maxlength:1000},
  refundAmount:{type:Number,default:0,min:0},
  refundBankReference:{type:String,maxlength:120},
  refundRequestedAt:Date,refundReviewedBy:{type:Schema.Types.ObjectId,ref:"User"},refundReviewedAt:Date,
  sellerPaymentReference:{type:String,default:"",maxlength:120},
  adminBankReference:{type:String,maxlength:120},
  adminNote:{type:String,default:"",maxlength:1000},
  reviewedBy:{type:Schema.Types.ObjectId,ref:"User"},reviewedAt:Date,startsAt:Date,endsAt:Date,
},{timestamps:true,versionKey:false})
requestSchema.index({storeId:1,createdAt:-1})
requestSchema.index({status:1,startsAt:1,endsAt:1})
// Only one live promotion of each kind per product/shop; expired records are
// explicitly rolled forward by the Admin activation procedure.
requestSchema.index({type:1,storeId:1,productId:1},
  {unique:true,partialFilterExpression:{status:"ACTIVE"}})
requestSchema.index({storeId:1,type:1,endsAt:-1})
requestSchema.index({adminBankReference:1},
  {unique:true,partialFilterExpression:{adminBankReference:{$type:"string"}}})
requestSchema.index({refundBankReference:1},{unique:true,partialFilterExpression:{refundBankReference:{$type:"string"}}})
export const MarketPromotionRequest=registerModel<IMarketPromotionRequest>("MarketplacePromotionRequest",requestSchema)

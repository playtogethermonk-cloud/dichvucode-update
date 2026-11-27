import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Official-only special purchase path. Limits and budgets updated atomically with wallet checkout. */
export interface IMarketFlashCampaign extends Document {
  productId:Types.ObjectId;createdBy:Types.ObjectId;title:string;campaignPrice:number;
  startsAt:Date;endsAt:Date;limitUnits:number;perBuyerLimit:number;maxBudget:number;
  usedUnits:number;usedBudget:number;status:"ACTIVE"|"PAUSED";createdAt:Date
}
const schema=new Schema<IMarketFlashCampaign>({
  productId:{type:Schema.Types.ObjectId,ref:"MarketplaceProduct",required:true,index:true},
  createdBy:{type:Schema.Types.ObjectId,ref:"User",required:true},
  title:{type:String,required:true,maxlength:120},
  campaignPrice:{type:Number,required:true,min:1000,max:100000000},
  startsAt:{type:Date,required:true},endsAt:{type:Date,required:true},
  limitUnits:{type:Number,required:true,min:1,max:100000},
  perBuyerLimit:{type:Number,required:true,min:1,max:10},
  maxBudget:{type:Number,required:true,min:1000,max:1000000000},
  usedUnits:{type:Number,required:true,default:0,min:0},
  usedBudget:{type:Number,required:true,default:0,min:0},
  status:{type:String,enum:["ACTIVE","PAUSED"],default:"PAUSED"},
},{timestamps:true,versionKey:false})
schema.index({status:1,startsAt:1,endsAt:1})
schema.index({productId:1,status:1},{unique:true,partialFilterExpression:{status:"ACTIVE"}})
export const MarketFlashCampaign=registerModel<IMarketFlashCampaign>("MarketplaceFlashCampaign",schema)
export interface IMarketFlashBuyerUsage extends Document {campaignId:Types.ObjectId;buyerId:Types.ObjectId;units:number}
const usageSchema=new Schema<IMarketFlashBuyerUsage>({
  campaignId:{type:Schema.Types.ObjectId,required:true},buyerId:{type:Schema.Types.ObjectId,required:true},
  units:{type:Number,required:true,min:1},
},{timestamps:true,versionKey:false})
usageSchema.index({campaignId:1,buyerId:1},{unique:true})
export const MarketFlashBuyerUsage=registerModel<IMarketFlashBuyerUsage>("MarketplaceFlashBuyerUsage",usageSchema)

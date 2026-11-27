import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, adminProcedure, loggedProcedure, protectedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { getExtraFlags } from "@/features/marketplace/extension-guards"
import { canBrowseOfficial, getMarketplaceFlags } from "@/features/marketplace/visibility"
import { MarketProduct, MarketStock, MarketStore } from "@/features/marketplace/models"
import { MarketFlashCampaign } from "@/features/marketplace/flash-campaign-models"
import { effectiveMarketPrice } from "@/features/marketplace/extension-policies.mjs"
import { checkoutMarketCart } from "@/features/marketplace/cart"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { planFlashPurchase } from "@/features/marketplace/flash-campaign-policy.mjs"
const id=z.string().regex(/^[a-f0-9]{24}$/i)
const serialize=(c:any)=>({id:String(c._id),productId:String(c.productId),title:c.title,price:c.campaignPrice,
  startsAt:c.startsAt,endsAt:c.endsAt,limitUnits:c.limitUnits,perBuyerLimit:c.perBuyerLimit,
  maxBudget:c.maxBudget,usedUnits:c.usedUnits,usedBudget:c.usedBudget,status:c.status,createdAt:c.createdAt})
const rate=(name:string,userId:string)=>consumeRateLimit(mutationLimiter,composeKey(name,userId),"Marketplace Flash Sale")
export const marketplaceFlashRouter=createTRPCRouter({
  public:loggedProcedure.query(async()=>{
    await connectDB()
    if(!(await getExtraFlags()).flashSales || !canBrowseOfficial(await getMarketplaceFlags()))return []
    const now=new Date()
    const campaigns=await MarketFlashCampaign.find({status:"ACTIVE",startsAt:{$lte:now},endsAt:{$gt:now},
      $expr:{$and:[{$lt:["$usedUnits","$limitUnits"]},{$lt:["$usedBudget","$maxBudget"]}]}}).sort({startsAt:-1}).limit(80).lean()
    if(!campaigns.length)return []
    const products=await MarketProduct.find({_id:{$in:campaigns.map(c=>c.productId)},status:"ACTIVE",
      deliveryMode:{$in:["MANUAL","INSTANT_STOCK"]}}).lean()
    const official=await MarketStore.find({ownerType:"SYSTEM",status:"ACTIVE",_id:{$in:products.map(p=>p.storeId)}}).lean()
    const storeIds=new Set(official.map(s=>String(s._id)))
    const results=[]
    for(const c of campaigns){
      const p=products.find(p=>String(p._id)===String(c.productId)&&storeIds.has(String(p.storeId)))
      if(!p)continue
      const regularPrice=effectiveMarketPrice(p,now.getTime())
      try{planFlashPurchase(c,regularPrice,1,now.getTime())}catch{continue}
      if(p.deliveryMode==="INSTANT_STOCK"&&!(await MarketStock.exists({productId:p._id,status:"AVAILABLE"})))continue
      results.push({...serialize(c),name:p.name,slug:p.slug,regularPrice,deliveryMode:p.deliveryMode})
    }
    return results.slice(0,30)
  }),
  buy:protectedProcedure.input(z.object({campaignId:id,quantity:z.number().int().min(1).max(10),idempotencyKey:z.uuid()}).strict())
    .mutation(async({ctx,input})=>{
      await rate("market.flash.buy",String(ctx.user._id));await connectDB()
      // All caps, price, stock and wallet must be checked AGAIN within checkout's transaction.
      const campaign=await MarketFlashCampaign.findById(input.campaignId).lean()
      if(!campaign)throw new TRPCError({code:"NOT_FOUND"})
      return checkoutMarketCart(ctx.user._id,input.idempotencyKey,[{productId:String(campaign.productId),quantity:input.quantity}],"","",input.campaignId)
    }),
})
export const adminMarketplaceFlashRouter=createTRPCRouter({
  officialProducts:adminProcedure.query(async()=>{
    await connectDB();const store=await MarketStore.findOne({ownerType:"SYSTEM",slug:"vnhost-official"}).lean()
    if(!store)return []
    const products=await MarketProduct.find({storeId:store._id,status:"ACTIVE",deliveryMode:{$in:["MANUAL","INSTANT_STOCK"]}})
      .sort({createdAt:-1}).limit(200).lean()
    return products.map(p=>({id:String(p._id),name:p.name,price:effectiveMarketPrice(p)}))
  }),
  list:adminProcedure.query(async()=>{await connectDB();return (await MarketFlashCampaign.find().sort({createdAt:-1}).limit(150).lean()).map(serialize)}),
  create:adminProcedure.input(z.object({productId:id,title:z.string().trim().min(5).max(120),
    price:z.number().int().min(1000).max(100000000),startsAt:z.date(),endsAt:z.date(),
    limitUnits:z.number().int().min(1).max(100000),perBuyerLimit:z.number().int().min(1).max(10),
    maxBudget:z.number().int().min(1000).max(1000000000)}).strict()).mutation(async({ctx,input})=>{
    await rate("market.flash.admin.create",String(ctx.user._id));await connectDB()
    if(!(await getExtraFlags()).flashSales)throw new TRPCError({code:"PRECONDITION_FAILED",message:"Admin chưa mở Flash Sale"})
    const p=await MarketProduct.findOne({_id:input.productId,status:"ACTIVE",deliveryMode:{$in:["MANUAL","INSTANT_STOCK"]}}).lean()
    const store=p&&await MarketStore.findOne({_id:p.storeId,ownerType:"SYSTEM",status:"ACTIVE"}).lean()
    if(!p||!store||p.price<=input.price)throw new TRPCError({code:"BAD_REQUEST",message:"Chỉ hàng Official không qua API, giá giảm phải nhỏ hơn giá gốc"})
    const now=Date.now()
    if(input.startsAt.getTime()<now-60000||input.endsAt.getTime()<=input.startsAt.getTime()||
      input.endsAt.getTime()-input.startsAt.getTime()>30*86400000)
      throw new TRPCError({code:"BAD_REQUEST",message:"Thời gian phải nằm trong tối đa 30 ngày tương lai"})
    const priceAtStart=effectiveMarketPrice(p,input.startsAt.getTime())
    const priceAtEnd=effectiveMarketPrice(p,input.endsAt.getTime()-1)
    const maxDiscount=(Math.min(priceAtStart,priceAtEnd)-input.price)*input.limitUnits
    if(input.price>=Math.min(priceAtStart,priceAtEnd)||!Number.isSafeInteger(maxDiscount)||input.maxBudget<1000)
      throw new TRPCError({code:"BAD_REQUEST",message:"Ngân sách không hợp lệ"})
    const item=await MarketFlashCampaign.create({productId:p._id,createdBy:ctx.user._id,title:input.title,
      campaignPrice:input.price,startsAt:input.startsAt,endsAt:input.endsAt,
      limitUnits:input.limitUnits,perBuyerLimit:input.perBuyerLimit,maxBudget:input.maxBudget,status:"PAUSED"})
    return {id:String(item._id)}
  }),
  setStatus:adminProcedure.input(z.object({campaignId:id,status:z.enum(["ACTIVE","PAUSED"])}).strict()).mutation(async({ctx,input})=>{
    await rate("market.flash.admin.status",String(ctx.user._id));await connectDB()
    const c=await MarketFlashCampaign.findOne({_id:input.campaignId}).lean()
    if(!c)throw new TRPCError({code:"NOT_FOUND"})
    if(input.status==="ACTIVE"){
      if(!(await getExtraFlags()).flashSales)throw new TRPCError({code:"PRECONDITION_FAILED",message:"Flash Sale đang tắt"})
      if(c.endsAt.getTime()<=Date.now()||c.usedUnits>=c.limitUnits||c.usedBudget>=c.maxBudget)
        throw new TRPCError({code:"PRECONDITION_FAILED",message:"Chiến dịch đã hết hạn hoặc hết ngân sách"})
      // An elapsed campaign cannot sell anymore; retire old ACTIVE records
      // before enforcing the one-live-campaign-per-product unique index.
      await MarketFlashCampaign.updateMany({status:"ACTIVE",endsAt:{$lte:new Date()}},{$set:{status:"PAUSED"}})
      const overlap=await MarketFlashCampaign.exists({productId:c.productId,status:"ACTIVE",_id:{$ne:c._id}})
      if(overlap)throw new TRPCError({code:"CONFLICT",message:"Sản phẩm đã có chiến dịch đang mở"})
    }
    const updated=await MarketFlashCampaign.updateOne({_id:c._id,status:c.status},{$set:{status:input.status}})
    if(!updated.matchedCount)throw new TRPCError({code:"CONFLICT",message:"Có Admin khác vừa chỉnh sửa"})
    return {ok:true}
  }),
})

import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, adminProcedure, loggedProcedure, protectedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { withMarketTransaction } from "@/features/marketplace/finance"
import { requireExtraEnabled, getExtraFlags, requireStoreRole } from "@/features/marketplace/extension-guards"
import { getMarketplaceFlags, canBrowseSellers } from "@/features/marketplace/visibility"
import { MarketProduct, MarketStore, MarketStock } from "@/features/marketplace/models"
import { MarketPromotionRates, MarketPromotionRequest } from "@/features/marketplace/promotion-models"
import { MarketAdConversion } from "@/features/marketplace/promotion-analytics-models"
import { meterAdEvent } from "@/features/marketplace/ad-metering"
import { effectiveMarketPrice } from "@/features/marketplace/extension-policies.mjs"
import { promotionPrice } from "@/features/marketplace/promotion-policy.mjs"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { createForUser } from "@/services/notification.service"
const id = z.string().regex(/^[0-9a-f]{24}$/i)
const type = z.enum(["SPONSORED_PRODUCT", "SELLER_PREMIUM"])
const billingMode = z.enum(["FLAT_DAY", "CPC", "CPM"])
const rate = (key: string, uid: string) => consumeRateLimit(mutationLimiter, composeKey(key, uid), "Marketplace promotions")
const view = (x: any) => ({
  id: String(x._id), storeId: String(x.storeId), sellerId: String(x.sellerId),
  productId: x.productId ? String(x.productId) : null, type: x.type, days: x.days,
  unitDayPrice: x.unitDayPrice, amount: x.amount, status: x.status,
  billingMode: x.billingMode || "FLAT_DAY", unitEventPrice: x.unitEventPrice || 0, spentVnd: x.spentVnd || 0,
  impressions: x.impressions || 0, clicks: x.clicks || 0,
dailyBudgetVnd: x.dailyBudgetVnd || 0, dailySpentVnd: x.dailySpentVnd || 0, dailySpentDay: x.dailySpentDay || "",
    renewedFromId: x.renewedFromId ? String(x.renewedFromId) : null,
  refundStatus: x.refundStatus || "NONE", refundReason: x.refundReason || "", refundAmount: x.refundAmount || 0,
  refundBankReference: x.refundBankReference || "", refundRequestedAt: x.refundRequestedAt || null,
  sellerPaymentReference: x.sellerPaymentReference || "", adminBankReference: x.adminBankReference || "",
  adminNote: x.adminNote || "", reviewedBy: x.reviewedBy ? String(x.reviewedBy) : null,
  startsAt: x.startsAt || null, endsAt: x.endsAt || null, createdAt: x.createdAt
})
async function rates() {
  const r = await MarketPromotionRates.findOne({ key: "global" }).lean()
  return {
    sponsoredDayPrice: r?.sponsoredDayPrice ?? null, premiumDayPrice: r?.premiumDayPrice ?? null,
    cpcPrice: r?.cpcPrice ?? 500, cpmPrice: r?.cpmPrice ?? 20000
  }
}
export const marketplacePromotionsRouter = createTRPCRouter({
  rates: protectedProcedure.query(async () => { await connectDB(); return rates() }),
  mine: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ chủ shop quản lý quảng bá" })
    return (await MarketPromotionRequest.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(80).lean()).map(view)
  }),
  request: protectedProcedure.input(z.object({
    type, productId: id.optional(), days: z.number().int().min(1).max(30),
    billingMode: billingMode.default("FLAT_DAY"), budgetVnd: z.number().int().min(10000).max(100000000).optional(),
    dailyBudgetVnd: z.number().int().min(1000).max(100000000).optional(),
    paymentReference: z.string().trim().min(6).max(120)
  }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.promotion.request", String(ctx.user._id))
    await connectDB()
    await requireExtraEnabled("sellerPromotions")
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner || store.status !== "ACTIVE" || store.ownerType !== "SELLER")
      throw new TRPCError({ code: "FORBIDDEN" })
    if (input.type === "SELLER_PREMIUM" && (input.productId || input.billingMode !== "FLAT_DAY"))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Gói shop không gắn sản phẩm hoặc hình thức CPC/CPM" })
    if (input.billingMode !== "FLAT_DAY" && input.type !== "SPONSORED_PRODUCT")
      throw new TRPCError({ code: "BAD_REQUEST" })
    if (input.type === "SPONSORED_PRODUCT" && !input.productId)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Cần chọn sản phẩm quảng bá" })
    if (input.productId && !await MarketProduct.exists({ _id: input.productId, storeId: store._id, status: "ACTIVE" }))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Sản phẩm không còn bán" })
    const pending = await MarketPromotionRequest.countDocuments({ storeId: store._id, status: "REQUESTED" })
    if (pending >= 5)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tối đa 5 yêu cầu chờ xác minh" })
    const r = await rates(), unitDayPrice = input.type === "SELLER_PREMIUM" ? r.premiumDayPrice : r.sponsoredDayPrice
    if (!unitDayPrice)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Admin chưa cấu hình bảng giá quảng bá" })
    const unitEventPrice = input.billingMode === "CPC" ? r.cpcPrice : input.billingMode === "CPM" ? r.cpmPrice : 0
    const amount = input.billingMode === "FLAT_DAY" ? promotionPrice(input.days, unitDayPrice) : input.budgetVnd
    if (!amount || (!Number.isSafeInteger(unitEventPrice)) || (input.billingMode !== "FLAT_DAY" && amount < unitEventPrice) ||
      (input.dailyBudgetVnd !== undefined && (input.billingMode === "FLAT_DAY" || input.dailyBudgetVnd > amount || input.dailyBudgetVnd < unitEventPrice)))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Ngân sách quảng cáo không hợp lệ hoặc nhỏ hơn một đơn vị tính phí" })
    const item = await MarketPromotionRequest.create({
      storeId: store._id, sellerId: ctx.user._id,
      productId: input.type === "SPONSORED_PRODUCT" ? input.productId : undefined, type: input.type, days: input.days,
unitDayPrice, unitEventPrice, billingMode: input.billingMode, amount, dailyBudgetVnd: input.dailyBudgetVnd || 0,
        sellerPaymentReference: input.paymentReference, status: "REQUESTED"
    })
    return { id: String(item._id), amount, status: item.status }
  }),
  cancelRequest: protectedProcedure.input(z.object({ requestId: id }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.promotion.cancel", String(ctx.user._id))
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    const updated = await MarketPromotionRequest.updateOne({ _id: input.requestId, storeId: store._id, status: "REQUESTED" }, { $set: { status: "CANCELLED" } })
    if (!updated.modifiedCount)
      throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu không còn chờ" })
    return { ok: true }
  }),
  /** Events are authenticated and daily-deduplicated. Only billable when manually funded. */
recordSponsoredEvent: protectedProcedure.input(z.object({ promotionId: id, kind: z.enum(["IMPRESSION",
    "CLICK"]) }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.ads.event." + input.promotionId + "." + input.kind, String(ctx.user._id))
    await connectDB()
    if (!(await getExtraFlags()).sellerPromotions || !canBrowseSellers(await getMarketplaceFlags()))
      return { recorded: false, reason: "DISABLED" }
    const p = await MarketPromotionRequest.findOne({ _id: input.promotionId, status: "ACTIVE", type: "SPONSORED_PRODUCT" }).lean()
    if (!p?.productId || !await MarketStore.exists({ _id: p.storeId, status: "ACTIVE", ownerType: "SELLER", acceptingOrders: { $ne: false } }) ||
      !await MarketProduct.exists({ _id: p.productId, storeId: p.storeId, status: "ACTIVE" }))
      return { recorded: false, reason: "NOT_ELIGIBLE" }
    return meterAdEvent(input.promotionId, ctx.user._id, input.kind)
  }),
  campaignStats: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    const requests = await MarketPromotionRequest.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(100).lean()
    const ids = requests.map(r => r._id)
    const conversions = await MarketAdConversion.aggregate([{ $match: { promotionId: { $in: ids } } },
    { $group: { _id: "$promotionId", orders: { $sum: 1 }, attributedOrderValue: { $sum: "$orderTotal" } } }])
    const byId = new Map(conversions.map(c => [String(c._id), c]))
    return requests.map(r => ({
      id: String(r._id), type: r.type, status: r.status, billingMode: r.billingMode || "FLAT_DAY",
      budget: r.amount, spent: r.spentVnd || 0, remaining: r.billingMode === "FLAT_DAY" ? null : Math.max(0, r.amount - (r.spentVnd || 0)),
      impressions: r.impressions || 0, clicks: r.clicks || 0,
      clickRate: r.impressions ? Number(((r.clicks || 0) * 100 / r.impressions).toFixed(2)) : null,
      attributedOrders: byId.get(String(r._id))?.orders || 0,
      attributedOrderValue: byId.get(String(r._id))?.attributedOrderValue || 0,
      startsAt: r.startsAt || null, endsAt: r.endsAt || null
    }))
  }),
  /** Private printable internal reconciliation record, NOT a tax e-invoice. */
  receipt: protectedProcedure.input(z.object({ requestId: id }).strict()).query(async ({ ctx, input }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    const [r, shop] = await Promise.all([
      MarketPromotionRequest.findOne({ _id: input.requestId, storeId: store._id }).lean(),
      MarketStore.findById(store._id).select("name slug").lean(),
    ])
    if (!r || !shop)
      throw new TRPCError({ code: "NOT_FOUND" })
    return {
      number: "MKP-" + String(r._id).toUpperCase(), service: r.type, status: r.status,
      shopName: shop.name, days: r.days, billingMode: r.billingMode || "FLAT_DAY", unitPrice: r.billingMode === "FLAT_DAY" ? r.unitDayPrice : r.unitEventPrice,
      paidAmount: r.amount, spentVnd: r.spentVnd || 0, refundAmount: r.refundAmount || 0, refundStatus: r.refundStatus || "NONE",
      sellerReference: r.sellerPaymentReference, bankReference: r.adminBankReference || "", refundBankReference: r.refundBankReference || "",
      requestedAt: r.createdAt, verifiedAt: r.reviewedAt || null, startsAt: r.startsAt || null, endsAt: r.endsAt || null,
      reviewedBy: r.reviewedBy ? String(r.reviewedBy) : null
    }
  }),
requestRefund: protectedProcedure.input(z.object({ requestId: id,
    reason: z.string().trim().min(20).max(1000) }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.promotion.refund", String(ctx.user._id))
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
const record = await MarketPromotionRequest.findOneAndUpdate({ _id: input.requestId, storeId: store._id, status: "ACTIVE",
      refundStatus: { $in: [null, "NONE", "REJECTED"] } }, { $set: { refundStatus: "REQUESTED", refundReason: input.reason,
      refundRequestedAt: new Date() } }, { new: true })
    if (!record)
      throw new TRPCError({ code: "CONFLICT", message: "Gói không còn hoạt động hoặc đã có yêu cầu hoàn phí" })
    return { ok: true }
  }),
  /** Sponsored cards are independent from organic ranking and visibly labeled. */
  featured: loggedProcedure.query(async () => {
    await connectDB()
    if (!(await getExtraFlags()).sellerPromotions || !canBrowseSellers(await getMarketplaceFlags()))
      return []
    const now = new Date()
    const slots = await MarketPromotionRequest.find({ type: "SPONSORED_PRODUCT", status: "ACTIVE", startsAt: { $lte: now }, endsAt: { $gt: now } })
      .sort({ startsAt: -1 }).limit(60).lean()
    if (!slots.length)
      return []
    const storeIds = [...new Set(slots.map(s => String(s.storeId)))]
    const productIds = slots.flatMap(s => s.productId ? [s.productId] : [])
    const [stores, products, stockRows] = await Promise.all([
      MarketStore.find({ _id: { $in: storeIds }, ownerType: "SELLER", status: "ACTIVE", acceptingOrders: { $ne: false } }).lean(),
      MarketProduct.find({ _id: { $in: productIds }, status: "ACTIVE", deliveryMode: { $in: ["MANUAL", "INSTANT_STOCK"] } }).lean(),
      MarketStock.aggregate([{ $match: { productId: { $in: productIds }, status: "AVAILABLE" } }, { $group: { _id: "$productId", count: { $sum: 1 } } }]),
    ])
    const validStores = new Map(stores.map(s => [String(s._id), s]))
    const inStock = new Set(stockRows.map(s => String(s._id)))
    return slots.flatMap(s => {
      if ((s.billingMode === "CPC" || s.billingMode === "CPM") && ((s.spentVnd || 0) >= s.amount ||
        (s.billingMode === "CPC" && s.amount - (s.spentVnd || 0) < (s.unitEventPrice || 0)) ||
        (s.dailyBudgetVnd > 0 && s.dailySpentDay === now.toISOString().slice(0, 10) &&
          s.dailyBudgetVnd - (s.dailySpentVnd || 0) < (s.billingMode === "CPC" ? (s.unitEventPrice || 0) : 1))))
        return []
      const shop = validStores.get(String(s.storeId))
      const p = products.find(p => String(p._id) === String(s.productId) && String(p.storeId) === String(s.storeId))
      if (!shop || !p || (p.deliveryMode === "INSTANT_STOCK" && !inStock.has(String(p._id))))
        return []
      return [{
        promotionId: String(s._id), productId: String(p._id), name: p.name, slug: p.slug, price: effectiveMarketPrice(p),
        store: { name: shop.name, slug: shop.slug }, label: "Được tài trợ"
      }]
    }).slice(0, 8)
  }),
})
export const adminMarketplacePromotionsRouter = createTRPCRouter({
  rates: adminProcedure.query(async () => { await connectDB(); return rates() }),
  setRates: adminProcedure.input(z.object({
    sponsoredDayPrice: z.number().int().min(1000).max(10000000),
    premiumDayPrice: z.number().int().min(1000).max(10000000),
    cpcPrice: z.number().int().min(10).max(50000), cpmPrice: z.number().int().min(1000).max(1000000)
  }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.promotion.pricing", String(ctx.user._id))
    await connectDB()
    await MarketPromotionRates.updateOne({ key: "global" }, { $set: { ...input, updatedBy: ctx.user._id } }, { upsert: true, runValidators: true })
    return { ok: true }
  }),
  campaignReport: adminProcedure.query(async () => {
    await connectDB()
    const recent = await MarketPromotionRequest.find({ type: "SPONSORED_PRODUCT" }).sort({ createdAt: -1 }).limit(200).lean()
    const conversions = await MarketAdConversion.aggregate([{ $match: { promotionId: { $in: recent.map(p => p._id) } } },
    { $group: { _id: "$promotionId", orders: { $sum: 1 }, orderValue: { $sum: "$orderTotal" } } }])
    const attributed = new Map(conversions.map(c => [String(c._id), c]))
    return recent.map(p => ({
      id: String(p._id), storeId: String(p.storeId), productId: String(p.productId || ""),
      billingMode: p.billingMode || "FLAT_DAY", status: p.status, budget: p.amount,
      billingRate: p.unitEventPrice || 0, spent: p.spentVnd || 0, dailyLimit: p.dailyBudgetVnd || 0,
      impressions: p.impressions || 0, clicks: p.clicks || 0,
      ctr: p.impressions ? Number(((p.clicks || 0) * 100 / p.impressions).toFixed(2)) : null,
      attributedOrders: attributed.get(String(p._id))?.orders || 0,
      attributedValue: attributed.get(String(p._id))?.orderValue || 0,
      endsAt: p.endsAt || null, reviewedAt: p.reviewedAt || null
    }))
  }),
  requests: adminProcedure.query(async () => {
    await connectDB()
    return (await MarketPromotionRequest.find().sort({ createdAt: -1 }).limit(200).lean()).map(view)
  }),
  decide: adminProcedure.input(z.object({
    requestId: id, decision: z.enum(["APPROVE_PAID", "REJECT"]),
    adminNote: z.string().trim().min(12).max(1000), bankReference: z.string().trim().max(120).default("")
  }).strict())
    .mutation(async ({ ctx, input }) => {
      await rate("market.promotion.decide", String(ctx.user._id))
      await connectDB()
      if (input.decision === "APPROVE_PAID" && input.bankReference.length < 6)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cần mã giao dịch ngân hàng đã đối soát" })
      const result = await withMarketTransaction(async (session) => {
        const request = await MarketPromotionRequest.findOne({ _id: input.requestId, status: "REQUESTED" }).session(session)
        if (!request)
          throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu đã được xử lý" })
        const store = await MarketStore.findOne({ _id: request.storeId, ownerType: "SELLER" }).session(session)
        if (!store || store.status !== "ACTIVE")
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gian hàng đã ngừng hoạt động" })
        if (input.decision === "APPROVE_PAID") {
          if (!(await getExtraFlags()).sellerPromotions)
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Quảng bá đang tắt" })
          if (request.productId && !await MarketProduct.exists({ _id: request.productId, storeId: request.storeId, status: "ACTIVE" }).session(session))
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Sản phẩm không còn hợp lệ" })
          const now = new Date()
          await MarketPromotionRequest.updateMany({ status: "ACTIVE", endsAt: { $lte: now } }, { $set: { status: "EXPIRED" } }, { session })
          const overlapping = await MarketPromotionRequest.exists({
            status: "ACTIVE", type: request.type, storeId: request.storeId,
            ...(request.type === "SPONSORED_PRODUCT" ? { productId: request.productId } : { productId: { $exists: false } })
          }).session(session)
          if (overlapping && request.type !== "SELLER_PREMIUM")
            throw new TRPCError({ code: "CONFLICT", message: "Sản phẩm đã có kỳ quảng bá đang chạy" })
const currentPremium = request.type === "SELLER_PREMIUM" ? await MarketPromotionRequest.findOne({ status: "ACTIVE",
            type: "SELLER_PREMIUM", storeId: request.storeId }).session(session) : null
          const uniqueRef = await MarketPromotionRequest.exists({ adminBankReference: input.bankReference }).session(session)
          if (uniqueRef)
            throw new TRPCError({ code: "CONFLICT", message: "Mã ngân hàng đã sử dụng trong chiến dịch khác" })
          if (currentPremium) {
            // Preserve the old invoice and paid dates; keep exactly one ACTIVE benefit record.
            await MarketPromotionRequest.updateOne({ _id: currentPremium._id, status: "ACTIVE" }, { $set: { status: "RENEWED" } }, { session })
            request.renewedFromId = currentPremium._id
          }
          request.status = "ACTIVE"
          request.startsAt = now
          request.endsAt = new Date(Math.max(now.getTime(), currentPremium?.endsAt?.getTime() || 0) + request.days * 86400000)
          request.adminBankReference = input.bankReference
        }
        else
          request.status = "REJECTED"
        request.adminNote = input.adminNote
        request.reviewedBy = ctx.user._id
        request.reviewedAt = new Date()
        await request.save({ session })
        return { sellerId: request.sellerId, status: request.status }
      })
      void createForUser(result.sellerId, {
        type: "system", title: "VNHost đã xử lý quảng bá gian hàng",
        content: result.status === "ACTIVE" ? "Đã xác minh thanh toán, chiến dịch được kích hoạt" : "Yêu cầu quảng bá không được chấp thuận",
        link: "/seller/promotions"
      }).catch(() => { })
      return { ok: true }
    }),
  /** Manual-only refunds: no wallet credit, bank payout or automatic approval. */
  decideRefund: adminProcedure.input(z.object({
    requestId: id, decision: z.enum(["CONFIRM_REFUNDED", "REJECT"]),
    amount: z.number().int().min(0).max(300000000), bankReference: z.string().trim().max(120),
    note: z.string().trim().min(12).max(1000)
  }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.promotion.refund.decide", String(ctx.user._id))
    await connectDB()
    if (input.decision === "CONFIRM_REFUNDED" && (!input.bankReference || input.bankReference.length < 6 || input.amount < 1))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Cần số tiền và mã chuyển khoản hoàn phí thực đã xác minh" })
    return withMarketTransaction(async (session) => {
      const r = await MarketPromotionRequest.findOne({ _id: input.requestId, status: "ACTIVE", refundStatus: "REQUESTED" }).session(session)
      if (!r)
        throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu không còn chờ hoàn phí" })
      const maxAmount = r.billingMode === "CPC" || r.billingMode === "CPM" ? Math.max(0, r.amount - (r.spentVnd || 0)) : r.amount
      if (input.decision === "CONFIRM_REFUNDED" && input.amount > maxAmount)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Số tiền hoàn lớn hơn phần chưa sử dụng" })
      if (input.decision === "CONFIRM_REFUNDED" && await MarketPromotionRequest.exists({ refundBankReference: input.bankReference }).session(session))
        throw new TRPCError({ code: "CONFLICT", message: "Mã giao dịch hoàn phí đã dùng" })
      r.refundStatus = input.decision === "CONFIRM_REFUNDED" ? "PAID" : "REJECTED"
      r.refundReviewedBy = ctx.user._id
      r.refundReviewedAt = new Date()
      r.adminNote = input.note
      if (input.decision === "CONFIRM_REFUNDED") {
        r.refundAmount = input.amount
        r.refundBankReference = input.bankReference
        r.status = "CANCELLED"
      }
      await r.save({ session })
      return { ok: true, status: r.refundStatus }
    })
  }),
})

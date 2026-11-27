import { MarketPostSettlementClaim } from "@/features/marketplace/recovery-models"
import { getExtraFlags } from "@/features/marketplace/extension-guards"
import { effectiveMarketPrice } from "@/features/marketplace/extension-policies.mjs"
import { getMarketplaceFlags, canBrowseOfficial, canBrowseSellers } from "@/features/marketplace/visibility"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { createTRPCRouter, loggedProcedure, protectedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { decryptValue } from "@/lib/encryption"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { MarketProduct, MarketStore, MarketStock, MarketOrder } from "@/features/marketplace/models"
import { marketImageFallback } from "@/features/marketplace/market-images"
import { MarketProductRanking } from "@/features/marketplace/ranking-models"
import { MarketReview } from "@/features/marketplace/trust-models"
import { checkoutMarketCart } from "@/features/marketplace/cart"
import { displayEscrowDeadline, DEFAULT_ESCROW_HOURS } from "@/features/marketplace/escrow-policy.mjs"
import { createForUser } from "@/services/notification.service"
import { releaseBalanceReservationAtomic } from "@/services/balance.service"
const objectId = z.string().regex(/^[0-9a-f]{24}$/i)
type ProductEvidence = { completedOrders?: number, rating?: number, ratingCount?: number }
const card = (p: any, shop: any, available: number, fallbackImage = "", evidence: ProductEvidence = {}) => ({
  id: String(p._id), slug: p.slug, name: p.name, category: p.category, description: p.description,
  price: effectiveMarketPrice(p), imageUrl: p.imageUrl || fallbackImage || "", originalPrice: p.price, deliveryMode: p.deliveryMode,
  status: p.status, available, sold: evidence.completedOrders, rating: evidence.rating, ratingCount: evidence.ratingCount,
  warrantyHours: p.warrantyHours ?? 48, serviceDurationDays: p.serviceDurationDays ?? null, variationGroup: p.variationGroup || "",
  variationLabel: p.variationLabel || "", acceptingOrders: shop.acceptingOrders !== false,
  store: { id: String(shop._id), slug: shop.slug, name: shop.name, ownerType: shop.ownerType },
})
export const marketplaceRouter = createTRPCRouter({
  list: loggedProcedure.input(z.object({
    search: z.string().trim().max(100).default(""),
    category: z.string().trim().max(80).default(""),
    page: z.number().int().min(1).max(1000).default(1),
    scope: z.enum(["OFFICIAL", "SELLER"]).default("OFFICIAL"),
    flashOnly: z.boolean().default(false),
    deliveryMode: z.enum(["ALL", "INSTANT_STOCK", "MANUAL", "SUPPLIER_API"]).default("ALL"),
    minPrice: z.number().int().min(0).max(1000000000).default(0),
    maxPrice: z.number().int().min(0).max(1000000000).default(0),
    sort: z.enum(["NEWEST", "PRICE_ASC", "PRICE_DESC", "POPULAR"]).default("NEWEST"),
  }).prefault({})).query(async ({ input }) => {
    await connectDB()
    const flags = await getMarketplaceFlags()
    if (input.scope === "OFFICIAL" ? !canBrowseOfficial(flags) : !canBrowseSellers(flags))
      return []
    if (input.flashOnly && !(await getExtraFlags()).flashSales)
      return []
    const allowedStores = await MarketStore.find({
      status: "ACTIVE",
      ownerType: input.scope === "OFFICIAL" ? "SYSTEM" : { $ne: "SYSTEM" }
    }).select("_id").lean()
    const filter: Record<string, unknown> = { status: "ACTIVE", storeId: { $in: allowedStores.map(x => x._id) } }
    if (input.category)
      filter.category = input.category
    if (input.flashOnly) {
      const now = new Date()
      filter.saleStartsAt = { $lte: now }
      filter.saleEndsAt = { $gt: now }
      filter.$expr = { $and: [{ $gte: ["$salePrice", 1000] }, { $lt: ["$salePrice", "$price"] }] }
    }
    if (input.maxPrice > 0 && input.minPrice > input.maxPrice)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Khoảng giá không hợp lệ" })
    if (input.minPrice > 0 || input.maxPrice > 0)
      filter.price = { ...(input.minPrice > 0 ? { $gte: input.minPrice } : {}), ...(input.maxPrice > 0 ? { $lte: input.maxPrice } : {}) }
    if (input.deliveryMode !== "ALL")
      filter.deliveryMode = input.deliveryMode
    if (input.search)
      filter.name = { $regex: input.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" }
    const sort: Record<string, 1 | -1> = input.sort === "PRICE_ASC" ? {
      price: 1 as const,
      _id: -1 as const
    } : input.sort === "PRICE_DESC" ? { price: -1 as const, _id: -1 as const } : { createdAt: -1 as const, _id: -1 as const }
    const items = input.sort === "POPULAR" ? await MarketProduct.aggregate([
      { $match: filter }, { $lookup: { from: MarketProductRanking.collection.name, localField: "_id", foreignField: "productId", as: "rank" } },
      { $addFields: { rankScore: { $ifNull: [{ $arrayElemAt: ["$rank.score", 0] }, 0] } } },
      { $sort: { rankScore: -1, createdAt: -1, _id: -1 } }, { $skip: (input.page - 1) * 24 }, { $limit: 24 },
    ]).option({ maxTimeMS: 12000 }) : await MarketProduct.find(filter).sort(sort).skip((input.page - 1) * 24).limit(24).lean()
    const shops = await MarketStore.find({ _id: { $in: items.map(p => p.storeId) }, status: "ACTIVE" }).lean()
    const shopMap = new Map(shops.map(s => [String(s._id), s]))
    const stockCounts = await MarketStock.aggregate<{
      _id: Types.ObjectId
      count: number
    }>([
      { $match: { productId: { $in: items.filter(p => p.deliveryMode === "INSTANT_STOCK").map(p => p._id) }, status: "AVAILABLE" } },
      { $group: { _id: "$productId", count: { $sum: 1 } } },
    ])
    const counts = new Map(stockCounts.map(x => [String(x._id), x.count]))
    // Rank is 90-day, policy-filtered completed purchases, NOT lifetime sales.
    const ids = items.map(x => x._id)
    const [rankRows, reviewRows, fallbackImages] = await Promise.all([
      MarketProductRanking.find({ productId: { $in: ids } }).select("productId completedOrders").lean(),
      MarketReview.aggregate<{ _id: Types.ObjectId, average: number, count: number }>([
        { $match: { productId: { $in: ids }, hidden: false } },
        { $group: { _id: "$productId", average: { $avg: "$stars" }, count: { $sum: 1 } } },
      ]),
      marketImageFallback(items),
    ])
    const ranks = new Map(rankRows.map(r => [String(r.productId), r.completedOrders]))
    const reviews = new Map(reviewRows.map(r => [String(r._id), r]))
    return items.filter(p => shopMap.has(String(p.storeId))).map(p => {
      const id = String(p._id), review = reviews.get(id)
      return card(p, shopMap.get(String(p.storeId)), counts.get(id) || 0, fallbackImages.get(id) || "", {
        completedOrders: ranks.get(id),
        rating: review ? Math.round(review.average * 10) / 10 : undefined,
        ratingCount: review?.count,
      })
    })
  }),
  categories: loggedProcedure.input(z.object({ scope: z.enum(["OFFICIAL", "SELLER"]).default("OFFICIAL") }).prefault({})).query(async ({ input }) => {
    await connectDB()
    const flags = await getMarketplaceFlags()
    if (input.scope === "OFFICIAL" ? !canBrowseOfficial(flags) : !canBrowseSellers(flags))
      return []
    const stores = await MarketStore.find({ status: "ACTIVE", ownerType: input.scope === "OFFICIAL" ? "SYSTEM" : { $ne: "SYSTEM" } }).select("_id").lean()
    const categories = await MarketProduct.distinct("category", { status: "ACTIVE", storeId: { $in: stores.map(x => x._id) } })
    return (categories as string[]).filter(Boolean).sort((a, b) => a.localeCompare(b, "vi")).slice(0, 80)
  }),
  detail: loggedProcedure.input(z.object({ slug: z.string().min(3).max(180) })).query(async ({ input }) => {
    await connectDB()
    const p = await MarketProduct.findOne({ slug: input.slug, status: "ACTIVE" }).lean()
    if (!p)
      return null
    const shop = await MarketStore.findOne({ _id: p.storeId, status: "ACTIVE" }).lean()
    if (!shop)
      return null
    const flags = await getMarketplaceFlags()
    if (shop.ownerType === "SYSTEM" ? !canBrowseOfficial(flags) : !canBrowseSellers(flags))
      return null
    const available = p.deliveryMode === "INSTANT_STOCK" ? await MarketStock.countDocuments({ productId: p._id, status: "AVAILABLE" }) : 0
    const fallbacks = await marketImageFallback([p])
    return card(p, shop, available, fallbacks.get(String(p._id)) || "")
  }),
  stores: loggedProcedure.input(z.object({ search: z.string().trim().max(80).default("") }).prefault({})).query(async ({ input }) => {
    await connectDB()
    if (!canBrowseSellers(await getMarketplaceFlags()))
      return []
    const query: Record<string, unknown> = { status: "ACTIVE", ownerType: { $ne: "SYSTEM" } }
    if (input.search) {
      const safe = input.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      query.$or = [{ name: { $regex: safe, $options: "i" } }, { category: { $regex: safe, $options: "i" } }]
    }
    const stores = await MarketStore.find(query).sort({ createdAt: -1 }).limit(60).lean()
    return stores.map(s => ({
      id: String(s._id), name: s.name, slug: s.slug, description: s.description, category: s.category,
      logoUrl: s.logoUrl || "", bannerUrl: s.bannerUrl || ""
    }))
  }),
  store: loggedProcedure.input(z.object({ slug: z.string().min(3).max(60) })).query(async ({ input }) => {
    await connectDB()
    const shop = await MarketStore.findOne({ slug: input.slug, status: "ACTIVE" }).lean()
    if (!shop)
      return null
    const flags = await getMarketplaceFlags()
    if (shop.ownerType === "SYSTEM" ? !canBrowseOfficial(flags) : !canBrowseSellers(flags))
      return null
    const products = await MarketProduct.find({ storeId: shop._id, status: "ACTIVE" }).sort({ createdAt: -1 }).limit(60).lean()
    const counts = await MarketStock.aggregate<{
      _id: Types.ObjectId
      count: number
    }>([
      { $match: { productId: { $in: products.filter(p => p.deliveryMode === "INSTANT_STOCK").map(p => p._id) }, status: "AVAILABLE" } },
      { $group: { _id: "$productId", count: { $sum: 1 } } },
    ])
    const available = new Map(counts.map(x => [String(x._id), x.count]))
    const fallbackImages = await marketImageFallback(products)
    return {
      id: String(shop._id), name: shop.name, slug: shop.slug, description: shop.description,
acceptingOrders: shop.acceptingOrders !== false, category: shop.category, products: products.map(p => card(p, shop,
        available.get(String(p._id)) || 0, fallbackImages.get(String(p._id)) || ""))
    }
  }),
  variations: loggedProcedure.input(z.object({ productId: objectId })).query(async ({ input }) => {
    await connectDB()
    const p = await MarketProduct.findOne({ _id: input.productId, status: "ACTIVE" }).lean()
    if (!p || !p.variationGroup)
      return []
    const store = await MarketStore.findOne({ _id: p.storeId, status: "ACTIVE" }).lean()
    if (!store)
      return []
    const flags = await getMarketplaceFlags()
    if (store.ownerType === "SYSTEM" ? !canBrowseOfficial(flags) : !canBrowseSellers(flags))
      return []
    const products = await MarketProduct.find({ storeId: p.storeId, variationGroup: p.variationGroup, status: "ACTIVE" }).limit(30).lean()
    return products.map(v => ({ id: String(v._id), slug: v.slug, label: v.variationLabel || v.name, price: effectiveMarketPrice(v) }))
  }),
  myOrders: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const orders = await MarketOrder.find({ buyerId: ctx.user._id }).sort({ createdAt: -1 }).limit(100).lean()
    // Order snapshots survive disabled products/shops. Resolve the channel from store IDs,
    // not from current product visibility, so historical purchases remain visible.
    const ids = [...new Set(orders.map(o => String(o.storeId)))]
    const shops = ids.length ? await MarketStore.find({ _id: { $in: ids } }).select("_id ownerType name").lean() : []
    const byStore = new Map(shops.map(shop => [String(shop._id), shop]))
    return orders.map(o => {
      const store = byStore.get(String(o.storeId))
      return {
        id: String(o._id), productName: o.productName, total: o.total, refundedAmount: o.refundedAmount || 0,
        quantity: o.quantity, status: o.status, paymentStatus: o.paymentStatus, createdAt: o.createdAt,
        deliveredAt: o.deliveredAt,
        storeType: store?.ownerType === "SYSTEM" ? "OFFICIAL" as const : store ? "SELLER" as const : "UNKNOWN" as const,
        storeName: store?.name || "Gian hàng không còn hiển thị"
      }
    })
  }),
  order: protectedProcedure.input(z.object({ id: objectId })).query(async ({ ctx, input }) => {
    await connectDB()
    const o = await MarketOrder.findOne({ _id: input.id, buyerId: ctx.user._id }).select("+encryptedDelivery").lean()
    if (!o)
      throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn hàng" })
    const recoveryClaim = await MarketPostSettlementClaim.findOne({ orderId: o._id, buyerId: ctx.user._id })
      .select("status refundAmount sellerShare collectedSeller").lean()
    const currentProduct = await MarketProduct.findOne({ _id: o.productId, status: "ACTIVE" }).select("slug storeId deliveryMode").lean()
    const currentShop = currentProduct ? await MarketStore.findOne({
      _id: currentProduct.storeId,
      status: "ACTIVE"
    }).select("ownerType acceptingOrders").lean() : null
    const purchaseFlags = currentShop ? await getMarketplaceFlags() : null
    const canReorder = !!(currentProduct && currentShop && purchaseFlags &&
      (currentShop.ownerType === "SYSTEM" ? canBrowseOfficial(purchaseFlags) : canBrowseSellers(purchaseFlags)) &&
      (currentShop.ownerType === "SYSTEM" || currentShop.acceptingOrders !== false))
    return {
      id: String(o._id), productName: o.productName, quantity: o.quantity, total: o.total, refundedAmount: o.refundedAmount || 0,
      recoveryClaim: recoveryClaim ? {
        status: recoveryClaim.status, amount: recoveryClaim.refundAmount,
        collected: recoveryClaim.collectedSeller, required: recoveryClaim.sellerShare
      } : null,
      deliveredQuantity: o.deliveredQuantity || 0, releasedAmount: o.releasedAmount || 0,
      reorderUrl: canReorder ? `/marketplace/product/${currentProduct!.slug}` : null,
      cancelReason: o.cancelReason || "", cancelRequestedAt: o.cancelRequestedAt || null,
canRequestCancel: o.deliveryMode === "MANUAL" && o.status === "AWAITING_SELLER" && o.paymentStatus === "RESERVED" && (o.deliveredQuantity || 0) === 0 && !o.disputedAt,
      productDescription: o.productDescription ?? "", warrantyHours: o.warrantyHours ?? 48, serviceDurationDays: o.serviceDurationDays ?? null, productTerms: o.productTerms ?? "",
      storePolicyVersion: o.storePolicyVersion || 1, storePolicySnapshot: o.storePolicySnapshot || [],
      deliveryMode: o.deliveryMode, status: o.status, paymentStatus: o.paymentStatus,
      createdAt: o.createdAt, deliveredAt: o.deliveredAt, deadlineAt: o.deadlineAt,
      reviewDeadlineAt: displayEscrowDeadline(o), escrowHours: o.escrowHours ?? DEFAULT_ESCROW_HOURS,
      receiptAcknowledgedAt: o.receiptAcknowledgedAt ?? null,
      disputeResolutionNote: o.disputeResolutionNote ?? "", disputeResolvedAt: o.disputeResolvedAt ?? null,
      delivery: ["DELIVERED", "COMPLETED", "DISPUTED"].includes(o.status) && o.paymentStatus === "CHARGED" ? decryptValue(o.encryptedDelivery) : null
    }
  }),
  partialDelivery: protectedProcedure.input(z.object({ id: objectId })).query(async ({ ctx, input }) => {
    await connectDB()
    const order = await MarketOrder.findOne({
      _id: input.id, buyerId: ctx.user._id, deliveryMode: "MANUAL",
      paymentStatus: "RESERVED", deliveredQuantity: { $gt: 0 }
    }).lean()
    if (!order)
      return { delivered: 0, total: 0, lines: [] as string[] }
    const items = await MarketStock.find({ orderId: order._id, status: { $in: ["RESERVED", "DELIVERED"] } })
      .select("+encryptedContent").sort({ _id: 1 }).limit(50).lean()
    return { delivered: items.length, total: order.quantity, lines: items.map(row => decryptValue(row.encryptedContent)) }
  }),
  requestCancel: protectedProcedure.input(z.object({ id: objectId, reason: z.string().trim().min(12).max(1200) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.cancel.request", String(ctx.user._id)), "buyer cancellation")
    await connectDB()
    // AUTOMATIC cancellation is deliberately limited to a manual Seller order that has
    // not entered processing, has not delivered even one item and still has an intact hold.
    // Never auto-refund supplier purchases or charged payments with unknown external effects.
    const order = await MarketOrder.findOneAndUpdate({
      _id: input.id, buyerId: ctx.user._id,
      deliveryMode: "MANUAL", status: "AWAITING_SELLER", paymentStatus: "RESERVED",
      deliveredQuantity: { $in: [0, null] }, disputedAt: { $exists: false }
    }, { $set: { status: "CANCELLING", cancelReason: input.reason, cancelRequestedAt: new Date() } }, { new: true })
    if (!order)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn đã giao, đang được xử lý hoặc không đủ điều kiện hủy tự động. Vui lòng liên hệ hỗ trợ." })
    try {
      const released = await releaseBalanceReservationAtomic(ctx.user._id, order.total, order.referenceId)
      if (!released)
        throw new Error("Không xác nhận được trạng thái tiền giữ")
await MarketOrder.updateOne({ _id: order._id, status: "CANCELLING", paymentStatus: "RESERVED" }, { $set: { status: "CANCELLED", paymentStatus: "RELEASED" } })
void createForUser(order.sellerId, { type: "order", title: "Buyer đã hủy đơn trước khi giao", content: "Đơn không còn nhận giao hàng. Kiểm tra chi tiết đơn để biết lý do.", link: "/seller/orders" })
      return { ok: true, status: "CANCELLED" as const }
    }
    catch {
      // Fail closed: do NOT auto-release twice or change the state back to sellable.
      await MarketOrder.updateOne({ _id: order._id, status: "CANCELLING" }, { $set: { status: "RECONCILING" } })
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Yêu cầu hủy cần Admin đối soát trạng thái tiền giữ; không gửi lại yêu cầu." })
    }
  }),
  cancelOverdue: protectedProcedure.input(z.object({ id: objectId })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.cancelOverdue", String(ctx.user._id)), "cancel overdue order")
    await connectDB()
    // Conditional status swap prevents a race with Seller delivery.
    const lock = await MarketOrder.findOneAndUpdate({
      _id: input.id, buyerId: ctx.user._id,
      deliveryMode: "MANUAL", status: "AWAITING_SELLER", paymentStatus: "RESERVED", deliveredQuantity: { $in: [0, null] }, deadlineAt: { $lte: new Date() }
    }, { $set: { status: "PROCESSING" } }, { new: true })
    if (!lock)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn chưa quá hạn hoặc đã thay đổi trạng thái" })
    const released = await releaseBalanceReservationAtomic(ctx.user._id, lock.total, lock.referenceId)
    if (!released) {
      await MarketOrder.updateOne({ _id: lock._id }, { $set: { status: "RECONCILING" } })
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Cần đối soát tiền giữ trước khi hủy đơn" })
    }
    await MarketOrder.updateOne({ _id: lock._id }, { $set: { status: "CANCELLED", paymentStatus: "RELEASED" } })
    return { ok: true }
  }),
  confirmReceipt: protectedProcedure.input(z.object({ id: objectId })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.confirmDelivery", String(ctx.user._id)), "confirm delivery")
    await connectDB()
    const order = await MarketOrder.findOneAndUpdate({ _id: input.id, buyerId: ctx.user._id,
      status: "DELIVERED", paymentStatus: "CHARGED", receiptAcknowledgedAt: { $exists: false } },
      { $set: { receiptAcknowledgedAt: new Date() } }, { new: true })
    if (!order) {
      const existing = await MarketOrder.findOne({ _id: input.id, buyerId: ctx.user._id, status: "DELIVERED", paymentStatus: "CHARGED" }).lean()
      if (!existing?.receiptAcknowledgedAt)
        throw new TRPCError({ code: "CONFLICT", message: "Đơn chưa được giao hoặc đã chuyển trạng thái" })
    }
    // Acknowledgement never changes balances/status. Buyer can still dispute until deadline.
    return { ok: true, pendingEscrow: true }
  }),
  dispute: protectedProcedure.input(z.object({ id: objectId, reason: z.string().trim().min(20).max(2000) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.dispute", String(ctx.user._id)), "market dispute")
    await connectDB()
    const now = new Date()
    const updated = await MarketOrder.findOneAndUpdate({
      _id: input.id, buyerId: ctx.user._id,
      status: "DELIVERED", paymentStatus: "CHARGED",
      $or: [
        { reviewDeadlineAt: { $gt: now } },
        // Legacy orders remain eligible to dispute while awaiting reviewed migration.
        { reviewDeadlineAt: { $exists: false }, deliveredAt: { $gt: new Date(now.getTime() - DEFAULT_ESCROW_HOURS * 3600000) } },
      ]
    }, { $set: { status: "DISPUTED", disputedAt: now, disputeReason: input.reason } }, { new: true })
    if (!updated)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn không còn trong thời hạn mở khiếu nại" })
    if (updated.deliveryMode !== "SUPPLIER_API")
      void createForUser(updated.sellerId, {
        type: "order", title: "Đơn hàng MMO có khiếu nại",
        content: "Vui lòng kiểm tra và phản hồi bộ phận hỗ trợ.", link: "/seller/orders"
      })
    return { ok: true }
  }),
  // Single-item checkout uses the SAME atomic transaction as the multi-store cart.
  // Retain compatibility with legacy single-order idempotency keys created by Phase 1.
  checkout: protectedProcedure.input(z.object({
    productId: objectId,
    quantity: z.number().int().min(1).max(500),
    idempotencyKey: z.uuid(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.checkout", String(ctx.user._id)), "market checkout")
    await connectDB()
    const legacy = await MarketOrder.findOne({ buyerId: ctx.user._id, idempotencyKey: input.idempotencyKey }).lean()
    if (legacy) {
      if (String(legacy.productId) !== input.productId || legacy.quantity !== input.quantity) {
        throw new TRPCError({ code: "CONFLICT", message: "Mã thanh toán đã được dùng cho một mặt hàng khác" })
      }
      return { orderId: String(legacy._id), status: legacy.status }
    }
    const group = await checkoutMarketCart(ctx.user._id, input.idempotencyKey, [
      { productId: input.productId, quantity: input.quantity },
    ])
    const order = await MarketOrder.findOne({ _id: group.orderIds[0], buyerId: ctx.user._id }).lean()
    if (!order)
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không tìm thấy đơn vừa thanh toán" })
    return { orderId: String(order._id), status: order.status }
  }),
})

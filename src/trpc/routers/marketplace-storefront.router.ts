import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { createTRPCRouter, loggedProcedure, protectedProcedure, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { MarketStore, MarketProduct, MarketOrder, MarketStock } from "@/features/marketplace/models"
import { MarketReview, MarketReviewFlag } from "@/features/marketplace/trust-models"
import { MarketStoreThread } from "@/features/marketplace/storefront-messages"
import { createForUser } from "@/services/notification.service"
import { MarketFollow } from "@/features/marketplace/extension-models"
import { MarketVoucher } from "@/features/marketplace/voucher-models"
import { MarketOperationAudit } from "@/features/marketplace/v4-models"
import { getExtraFlags } from "@/features/marketplace/extension-guards"
import { requireStoreRole } from "@/features/marketplace/extension-guards"
import { getMarketplaceFlags, canBrowseSellers, canBrowseOfficial } from "@/features/marketplace/visibility"
import { effectiveMarketPrice } from "@/features/marketplace/extension-policies.mjs"
import { User } from "@/models/user.model"
import { hasPremiumSeller } from "@/features/marketplace/promotion-access"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
const id = z.string().regex(/^[0-9a-f]{24}$/i)
const imageUrl = z.string().trim().max(1024).refine(value => {
  if (!value)
    return true
  if (/^\/uploads\/marketplace-store\/[a-z0-9/_-]+\.(?:png|jpe?g|webp)$/i.test(value))
    return true
  try {
    const u = new URL(value)
    return u.protocol === "https:" && !u.username && !u.password && !u.hash
  }
  catch {
    return false
  }
}, "Ảnh phải là URL HTTPS hợp lệ hoặc ảnh upload từ VNHost")
const policy = z.object({
  id: z.string().max(50), type: z.enum(["WARRANTY", "DELIVERY", "REFUND", "SUPPORT", "OTHER"]),
  title: z.string().trim().min(2).max(100), content: z.string().trim().min(10).max(3000)
}).strict()
const faq = z.object({ id: z.string().max(50), question: z.string().trim().min(5).max(220), answer: z.string().trim().min(5).max(2000) }).strict()
const collection = z.object({ id: z.string().trim().min(1).max(50), title: z.string().trim().min(2).max(80), productIds: z.array(id).max(20) }).strict()
const schedule = z.object({
  dayOfWeek: z.number().int().min(0).max(6), open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
}).strict().refine(s => s.open < s.close, "Giờ kết thúc phải sau giờ bắt đầu")
/**
 * Bộ dữ liệu Seller được phép tự chỉnh trên storefront công khai.
 * Điểm đánh giá, doanh số và người theo dõi KHÔNG thuộc schema này;
 * chúng phải được tổng hợp từ dữ liệu giao dịch/thao tác thực tế.
 */
const settingsInput = z.object({
  name: z.string().trim().min(3).max(100), description: z.string().trim().max(2000),
  logoUrl: imageUrl, bannerUrl: imageUrl,
  announcement: z.string().trim().max(1200),
  supportTimezone: z.string().trim().min(2).max(80), supportSchedule: z.array(schedule).max(14),
  policies: z.array(policy).max(8), faqs: z.array(faq).max(12),
  featuredProductIds: z.array(id).max(8),
  collections: z.array(collection).max(6),
}).strict().superRefine((v, ctx) => {
  if (new Set(v.policies.map(x => x.id)).size !== v.policies.length)
    ctx.addIssue({ code: "custom", path: ["policies"], message: "Chính sách trùng mã" })
  if (new Set(v.faqs.map(x => x.id)).size !== v.faqs.length)
    ctx.addIssue({ code: "custom", path: ["faqs"], message: "FAQ trùng mã" })
  if (new Set(v.collections.map(x => x.id)).size !== v.collections.length)
    ctx.addIssue({ code: "custom", path: ["collections"], message: "Bộ sưu tập trùng mã" })
  if (v.collections.some(c => new Set(c.productIds).size !== c.productIds.length))
    ctx.addIssue({ code: "custom", path: ["collections"], message: "Một sản phẩm không được lặp trong cùng bộ sưu tập" })
  try {
    new Intl.DateTimeFormat("en", { timeZone: v.supportTimezone })
  }
  catch {
    ctx.addIssue({ code: "custom", path: ["supportTimezone"], message: "Múi giờ không hợp lệ" })
  }
})
const safeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
async function activeStore(slug: string) {
  const flags = await getMarketplaceFlags()
  const store = await MarketStore.findOne({ slug, status: "ACTIVE" }).lean()
  if (!store)
    return null
  if (store.ownerType === "SYSTEM" ? !canBrowseOfficial(flags) : !canBrowseSellers(flags))
    return null
  return store
}
export const marketplaceStorefrontRouter = createTRPCRouter({
  mySettings: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ chủ shop được chỉnh hồ sơ công khai" })
    return {
      storeId: String(store._id), name: store.name, slug: store.slug, description: store.description,
      logoUrl: store.logoUrl || "", bannerUrl: store.bannerUrl || "", announcement: store.announcement || "",
      supportTimezone: store.supportTimezone || "Asia/Ho_Chi_Minh", supportSchedule: store.supportSchedule || [],
      policies: store.policies || [], faqs: store.faqs || [], featuredProductIds: (store.featuredProductIds || []).map(String),
      collections: (store.collections || []).map(c => ({ id: c.id, title: c.title, productIds: (c.productIds || []).map(String) }))
    }
  }),
  saveSettings: protectedProcedure.input(settingsInput).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.storefront.edit", String(ctx.user._id)), "edit storefront")
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    if (!isOwner || store.status !== "ACTIVE")
      throw new TRPCError({ code: "FORBIDDEN" })
    const selected = [...new Set([...input.featuredProductIds, ...input.collections.flatMap(c => c.productIds)])]
    const eligible = await MarketProduct.countDocuments({ _id: { $in: selected.map(x => new Types.ObjectId(x)) }, storeId: store._id, status: "ACTIVE" })
    if (eligible !== selected.length)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Sản phẩm ghim không thuộc gian hàng hoặc đã ngừng bán" })
    const before = { name: store.name, description: store.description, announcement: store.announcement, policies: store.policies, faqs: store.faqs }
    await MarketStore.updateOne({ _id: store._id, ownerId: ctx.user._id }, {
      $set: {
        ...input, featuredProductIds: input.featuredProductIds.map(x => new Types.ObjectId(x)),
        collections: input.collections.map(c => ({ id: c.id, title: c.title, productIds: c.productIds.map(x => new Types.ObjectId(x)) }))
      }, $inc: { policyVersion: 1 }
    }, { runValidators: true })
    void MarketOperationAudit.create({
      storeId: store._id, actorId: ctx.user._id, entityType: "STORE", entityId: store._id,
      action: "EDIT_STOREFRONT", before, after: {
        name: input.name, description: input.description, announcement: input.announcement,
        policies: input.policies, faqs: input.faqs
      }
    }).catch(() => { })
    return { ok: true }
  }),
  publicProfile: loggedProcedure.input(z.object({ slug: z.string().trim().min(3).max(60) })).query(async ({ input }) => {
    await connectDB()
    const store = await activeStore(input.slug)
    if (!store)
      return null
    const [productCount, followers, completed, reviews, delivery, premium, owner] = await Promise.all([
      MarketProduct.countDocuments({ storeId: store._id, status: "ACTIVE" }), MarketFollow.countDocuments({ storeId: store._id }),
      MarketOrder.countDocuments({ storeId: store._id, status: "COMPLETED" }),
      MarketReview.aggregate<{
        _id: null
        count: number
        average: number
      }>([{ $match: { storeId: store._id, hidden: false } }, { $group: { _id: null, count: { $sum: 1 }, average: { $avg: "$stars" } } }]),
      MarketOrder.aggregate<{
        _id: null
        averageMs: number
        count: number
      }>([{
        $match: {
          storeId: store._id, deliveryMode: "MANUAL", deliveredAt: { $type: "date" }, createdAt: { $type: "date" },
          status: { $in: ["DELIVERED", "COMPLETED"] }
        }
      }, { $project: { ms: { $subtract: ["$deliveredAt", "$createdAt"] } } },
      { $match: { ms: { $gte: 0 } } }, { $group: { _id: null, averageMs: { $avg: "$ms" }, count: { $sum: 1 } } }]),
      hasPremiumSeller(store._id), User.findById(store.ownerId).select("lastSeen").lean(),
    ])
    return {
      id: String(store._id), slug: store.slug, name: store.name, category: store.category, description: store.description,
      logoUrl: store.logoUrl || "", bannerUrl: store.bannerUrl || "", announcement: store.announcement || "",
      sellerLevel: store.ownerType === "SYSTEM" ? "OFFICIAL" as const : premium ? "PREMIUM" as const : "SELLER" as const,
      recentlyActive: !!owner?.lastSeen && Date.now() - new Date(owner.lastSeen).getTime() < 10 * 60 * 1000,
      supportTimezone: store.supportTimezone || "Asia/Ho_Chi_Minh", supportSchedule: store.supportSchedule || [],
      policies: store.policies || [], faqs: store.faqs || [], acceptingOrders: store.acceptingOrders !== false,
      featuredProductIds: (store.featuredProductIds || []).map(String),
      collections: (store.collections || []).map(c => ({ id: c.id, title: c.title, productIds: (c.productIds || []).map(String) })), createdAt: store.createdAt,
      stats: {
        productCount, followers, completed, reviewCount: reviews[0]?.count || 0,
        averageRating: reviews[0]?.count ? Math.round(reviews[0].average * 10) / 10 : null,
        manualDeliveryAverageMinutes: delivery[0]?.count && delivery[0].count >= 3 ? Math.round(delivery[0].averageMs / 60000) : null,
        manualDeliverySample: delivery[0]?.count || 0
      }
    }
  }),
  products: loggedProcedure.input(z.object({
    slug: z.string().min(3).max(60), page: z.number().int().min(1).max(10000).default(1),
    search: z.string().trim().max(100).default(""), category: z.string().trim().max(80).default(""), collectionId: z.string().trim().max(50).default(""),
    minPrice: z.number().int().min(0).max(1000000000).default(0), maxPrice: z.number().int().min(0).max(1000000000).default(0),
    delivery: z.enum(["ALL", "INSTANT_STOCK", "MANUAL"]).default("ALL"), inStock: z.boolean().default(false),
    warranty: z.boolean().default(false), sort: z.enum(["NEWEST", "PRICE_ASC", "PRICE_DESC", "BEST_SELLING", "TOP_RATED"]).default("NEWEST")
  }).strict()).query(async ({ input }) => {
    await connectDB()
    const store = await activeStore(input.slug)
    if (!store)
      return { items: [], total: 0, page: input.page, categories: [] as string[] }
    const filter: Record<string, unknown> = { storeId: store._id, status: "ACTIVE" }
    if (input.collectionId) {
      const c = (store.collections || []).find(x => x.id === input.collectionId)
      filter._id = { $in: c?.productIds || [] }
    }
    if (input.search)
      filter.name = { $regex: safeRegex(input.search), $options: "i" }
    if (input.category)
      filter.category = input.category
    if (input.delivery !== "ALL")
      filter.deliveryMode = input.delivery
    if (input.warranty)
      filter.warrantyHours = { $gt: 0 }
    if (input.maxPrice > 0 && input.maxPrice < input.minPrice)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Khoảng giá không hợp lệ" })
    if (input.minPrice || input.maxPrice)
      filter.price = { ...(input.minPrice ? { $gte: input.minPrice } : {}), ...(input.maxPrice ? { $lte: input.maxPrice } : {}) }
    if (input.inStock) {
      const available = await MarketStock.distinct("productId", { storeId: store._id, status: "AVAILABLE", batchQuarantined: { $ne: true } })
      filter.$or = [{ deliveryMode: "MANUAL" }, { deliveryMode: "INSTANT_STOCK", _id: { $in: available } }]
    }
const [total, categories] = await Promise.all([MarketProduct.countDocuments(filter), MarketProduct.distinct("category",
      { storeId: store._id, status: "ACTIVE" })])
    const sort: Record<string, 1 | -1> = input.sort === "PRICE_ASC" ? {
      price: 1 as const,
      _id: -1 as const
    } : input.sort === "PRICE_DESC" ? { price: -1 as const, _id: -1 as const } : { createdAt: -1 as const, _id: -1 as const }
    let products = await MarketProduct.find(filter).sort(sort).skip((input.page - 1) * 24).limit(24).lean()
    if (input.sort === "BEST_SELLING" || input.sort === "TOP_RATED") {
      // Seller catalog is capped at 5,000 items by existing product policy.
      // Aggregate all matching IDs BEFORE pagination to avoid ranking only one page.
      const candidate = await MarketProduct.find(filter).select("_id createdAt").sort({ createdAt: -1 }).limit(6000).lean()
      const ids = candidate.map(p => p._id)
      const counts = input.sort === "BEST_SELLING" ?
        await MarketOrder.aggregate<{
          _id: Types.ObjectId
          score: number
          count: number
        }>([{ $match: { productId: { $in: ids }, status: "COMPLETED" } }, {
          $group: {
            _id: "$productId", score: { $sum: "$quantity" },
            count: { $sum: 1 }
          }
        }]) :
        await MarketReview.aggregate<{
          _id: Types.ObjectId
          score: number
          count: number
        }>([{ $match: { productId: { $in: ids }, hidden: false } }, { $group: { _id: "$productId", score: { $avg: "$stars" }, count: { $sum: 1 } } }])
      const rank = new Map(counts.map(p => [String(p._id), p]))
      const ordered = candidate.sort((a, b) => {
        const x = rank.get(String(a._id)), y = rank.get(String(b._id))
        return (y?.score || 0) - (x?.score || 0) || (y?.count || 0) - (x?.count || 0) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      })
        .slice((input.page - 1) * 24, input.page * 24).map(p => p._id)
      products = await MarketProduct.find({ _id: { $in: ordered } }).lean()
      const indices = new Map(ordered.map((id, i) => [String(id), i]))
      products.sort((a, b) => (indices.get(String(a._id)) || 0) - (indices.get(String(b._id)) || 0))
    }
    const productIds = products.map(p => p._id)
    const [stock, sales, rating] = await Promise.all([
      MarketStock.aggregate<{
        _id: Types.ObjectId
        count: number
      }>([{ $match: { productId: { $in: productIds }, status: "AVAILABLE", batchQuarantined: { $ne: true } } },
      { $group: { _id: "$productId", count: { $sum: 1 } } }]),
      MarketOrder.aggregate<{
        _id: Types.ObjectId
        count: number
      }>([{ $match: { productId: { $in: productIds }, status: "COMPLETED" } }, { $group: { _id: "$productId", count: { $sum: "$quantity" } } }]),
      MarketReview.aggregate<{
        _id: Types.ObjectId
        count: number
        average: number
      }>([{ $match: { productId: { $in: productIds }, hidden: false } }, { $group: { _id: "$productId", count: { $sum: 1 }, average: { $avg: "$stars" } } }]),
    ])
const stockMap = new Map(stock.map(x => [String(x._id), x.count])), saleMap = new Map(sales.map(x => [String(x._id), x.count])),
      ratingMap = new Map(rating.map(x => [String(x._id), x]))
    const items = products.map(p => ({
      id: String(p._id), slug: p.slug, name: p.name, description: p.description, imageUrl: p.imageUrl || "", category: p.category,
      price: effectiveMarketPrice(p), originalPrice: p.price, deliveryMode: p.deliveryMode, warrantyHours: p.warrantyHours ?? 0,
      available: stockMap.get(String(p._id)) || 0, sold: saleMap.get(String(p._id)) || 0,
      rating: ratingMap.get(String(p._id))?.count ? Math.round((ratingMap.get(String(p._id))?.average || 0) * 10) / 10 : null,
      ratingCount: ratingMap.get(String(p._id))?.count || 0,
      store: { id: String(store._id), slug: store.slug, name: store.name, ownerType: store.ownerType, acceptingOrders: store.acceptingOrders !== false }
    }))
    return { items, total, page: input.page, categories: (categories as string[]).filter(Boolean).sort() }
  }),
  productReviews: loggedProcedure.input(z.object({ productId: id })).query(async ({ input }) => {
    await connectDB()
    const product = await MarketProduct.findById(input.productId).select("_id storeId status").lean()
    if (!product || product.status !== "ACTIVE")
      return {
        average: null as number | null, count: 0, items: [] as Array<{
          id: string
          stars: number
          comment: string
          createdAt: Date
          reply: string
          buyer: {
            username: string
            name: string
            avatar: string
            coverUrl: string
          } | null
        }>
      }
    const store = await MarketStore.findById(product.storeId).select("slug ownerType status").lean()
    if (!store || store.status !== "ACTIVE" || store.ownerType === "SELLER" && !(await activeStore(store.slug)))
      return {
        average: null as number | null, count: 0, items: [] as Array<{
          id: string
          stars: number
          comment: string
          createdAt: Date
          reply: string
          buyer: {
            username: string
            name: string
            avatar: string
            coverUrl: string
          } | null
        }>
      }
    const [sums, rows] = await Promise.all([MarketReview.aggregate<{
      _id: null
      average: number
      count: number
    }>([{ $match: { productId: product._id, hidden: false } }, {
      $group: {
        _id: null, average: { $avg: "$stars" },
        count: { $sum: 1 }
      }
    }]), MarketReview.find({ productId: product._id, hidden: false }).sort({ createdAt: -1 }).limit(20).lean()])
    const buyers = await User.find({ _id: { $in: rows.map(r => r.buyerId) } }).select("_id username fullname avatar publicCoverUrl reviewPrivacy").lean()
    const people = new Map(buyers.map(u => [String(u._id), u]))
    return {
      average: sums[0]?.count ? Math.round(sums[0].average * 10) / 10 : null, count: sums[0]?.count || 0,
      items: rows.map(r => {
        const u = people.get(String(r.buyerId))
        return {
          id: String(r._id), stars: r.stars, comment: r.comment, createdAt: r.createdAt, reply: r.sellerReply || "",
          buyer: u && u.reviewPrivacy !== "ANONYMOUS" ? {
            username: u.username, name: u.fullname || u.username, avatar: u.avatar || "",
            coverUrl: u.publicCoverUrl || ""
          } : null
        }
      })
    }
  }),
  publicVouchers: loggedProcedure.input(z.object({ slug: z.string().min(3).max(60) })).query(async ({ input }) => {
    await connectDB()
    const flags = await getExtraFlags()
    if (!flags.sellerVouchers)
      return []
    const store = await activeStore(input.slug)
    if (!store)
      return []
    const now = new Date()
    const rows = await MarketVoucher.find({
      storeId: store._id, active: true, startsAt: { $lte: now }, endsAt: { $gt: now },
      $expr: { $lt: ["$usedCount", "$maxUses"] }
    })
      .select("code percent minSubtotal endsAt maxUses usedCount").sort({ endsAt: 1 }).limit(10).lean()
    return rows.map(x => ({ code: x.code, percent: x.percent, minSubtotal: x.minSubtotal, endsAt: x.endsAt, remaining: x.maxUses - x.usedCount }))
  }),
  featuredProducts: loggedProcedure.input(z.object({ slug: z.string().min(3).max(60) })).query(async ({ input }) => {
    await connectDB()
    const store = await activeStore(input.slug)
    if (!store?.featuredProductIds?.length)
      return []
    const rows = await MarketProduct.find({ _id: { $in: store.featuredProductIds }, storeId: store._id, status: "ACTIVE" }).limit(8).lean()
    const stock = await MarketStock.aggregate<{
      _id: Types.ObjectId
      count: number
    }>([{ $match: { productId: { $in: rows.map(r => r._id) }, status: "AVAILABLE", batchQuarantined: { $ne: true } } },
    { $group: { _id: "$productId", count: { $sum: 1 } } }])
    const byStock = new Map(stock.map(s => [String(s._id), s.count]))
    const indexed = new Map(store.featuredProductIds.map((id, i) => [String(id), i]))
    return rows.sort((a, b) => (indexed.get(String(a._id)) || 0) - (indexed.get(String(b._id)) || 0)).map(p => ({
      id: String(p._id), slug: p.slug, name: p.name, category: p.category, description: p.description,
      imageUrl: p.imageUrl || "", price: effectiveMarketPrice(p), originalPrice: p.price, warrantyHours: p.warrantyHours || 0, deliveryMode: p.deliveryMode,
      available: byStock.get(String(p._id)) || 0, acceptingOrders: store.acceptingOrders !== false,
      store: { id: String(store._id), slug: store.slug, name: store.name, ownerType: store.ownerType }
    }))
  }),
  followState: protectedProcedure.input(z.object({ storeId: id })).query(async ({ ctx, input }) => {
    await connectDB()
    return { following: !!(await MarketFollow.exists({ userId: ctx.user._id, storeId: input.storeId })) }
  }),
  sendStoreMessage: protectedProcedure.input(z.object({ storeId: id, body: z.string().trim().min(2).max(1500) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.store.message", String(ctx.user._id)), "store message")
    await connectDB()
    const store = await MarketStore.findOne({ _id: input.storeId, status: "ACTIVE", ownerType: "SELLER" }).lean()
    if (!store || !(await activeStore(store.slug)))
      throw new TRPCError({ code: "NOT_FOUND" })
    if (String(store.ownerId) === String(ctx.user._id))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể gửi tin nhắn cho chính mình" })
    const thread = await MarketStoreThread.findOneAndUpdate({ storeId: store._id, buyerId: ctx.user._id }, {
      $push: { messages: { $each: [{ senderId: ctx.user._id, body: input.body, createdAt: new Date() }], $slice: -100 } },
      $set: { lastMessageAt: new Date() }, $setOnInsert: { storeId: store._id, buyerId: ctx.user._id }
    }, { upsert: true, new: true })
    if (store.ownerId)
      void createForUser(store.ownerId, {
        type: "message", title: "Tin nhắn mới tới gian hàng",
        content: "Buyer đã gửi câu hỏi về gian hàng", link: "/seller/messages"
      })
    return { ok: true, id: String(thread?._id) }
  }),
  buyerThreads: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const rows = await MarketStoreThread.find({ buyerId: ctx.user._id }).sort({ lastMessageAt: -1 }).limit(50).lean()
    const stores = await MarketStore.find({ _id: { $in: rows.map(r => r.storeId) } }).select("_id name slug").lean()
    const names = new Map(stores.map(s => [String(s._id), s]))
    return rows.map(r => ({
      storeId: String(r.storeId), storeName: names.get(String(r.storeId))?.name || "Gian hàng",
      slug: names.get(String(r.storeId))?.slug || "", lastMessageAt: r.lastMessageAt
    }))
  }),
  buyerThread: protectedProcedure.input(z.object({ storeId: id })).query(async ({ ctx, input }) => {
    await connectDB()
    const row = await MarketStoreThread.findOne({ storeId: input.storeId, buyerId: ctx.user._id }).lean()
    return { messages: (row?.messages || []).map(m => ({ mine: String(m.senderId) === String(ctx.user._id), body: m.body, createdAt: m.createdAt })) }
  }),
  sellerThreads: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id), "ORDERS")
    const rows = await MarketStoreThread.find({ storeId: store._id }).sort({ lastMessageAt: -1 }).limit(50).lean()
    const buyers = await User.find({ _id: { $in: rows.map(r => r.buyerId) } }).select("_id username fullname reviewPrivacy").lean()
    const persons = new Map(buyers.map(u => [String(u._id), u]))
    return rows.map(r => ({
      buyerId: String(r.buyerId), label: persons.get(String(r.buyerId))?.fullname || persons.get(String(r.buyerId))?.username || "Buyer",
      lastMessageAt: r.lastMessageAt,
      messages: r.messages.map(m => ({ mine: String(m.senderId) !== String(r.buyerId), body: m.body, createdAt: m.createdAt }))
    }))
  }),
  sellerReplyMessage: protectedProcedure.input(z.object({ buyerId: id, body: z.string().trim().min(2).max(1500) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.store.sellerreply", String(ctx.user._id)), "seller message")
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id), "ORDERS")
    const result = await MarketStoreThread.updateOne({ storeId: store._id, buyerId: input.buyerId }, {
      $push: { messages: { $each: [{ senderId: ctx.user._id, body: input.body, createdAt: new Date() }], $slice: -100 } },
      $set: { lastMessageAt: new Date() }
    })
    if (!result.matchedCount)
      throw new TRPCError({ code: "NOT_FOUND" })
    void createForUser(new Types.ObjectId(input.buyerId), {
      type: "message", title: "Seller trả lời tin nhắn", content: store.name,
      link: `/customer/marketplace/messages?storeId=${store._id}`
    })
    return { ok: true }
  }),
  myReviewPrivacy: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const user = await User.findById(ctx.user._id).select("reviewPrivacy publicCoverUrl").lean()
    return { reviewPrivacy: user?.reviewPrivacy || "NAME", publicCoverUrl: user?.publicCoverUrl || "" }
  }),
setReviewPrivacy: protectedProcedure.input(z.object({ reviewPrivacy: z.enum(["NAME", "ANONYMOUS"]), publicCoverUrl: imageUrl }).strict()).mutation(async ({ ctx, input }) => {
    await connectDB()
    await User.updateOne({ _id: ctx.user._id }, { $set: input })
    return { ok: true }
  }),
  publicUser: loggedProcedure.input(z.object({ username: z.string().trim().min(2).max(80) })).query(async ({ input }) => {
    await connectDB()
const u = await User.findOne({ username: input.username.toLowerCase(), banned: { $ne: 1 } }).select("username fullname avatar publicCoverUrl reviewPrivacy createdAt").lean()
    if (!u || u.reviewPrivacy === "ANONYMOUS")
      return null
    return { username: u.username, name: u.fullname || u.username, avatar: u.avatar || "", coverUrl: u.publicCoverUrl || "", createdAt: u.createdAt }
  }),
  flagReview: protectedProcedure.input(z.object({ reviewId: id, reason: z.string().trim().min(15).max(1000) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.review.flag", String(ctx.user._id)), "report review")
    await connectDB()
    const review = await MarketReview.findOne({ _id: input.reviewId, hidden: false }).lean()
    if (!review)
      throw new TRPCError({ code: "NOT_FOUND" })
    try {
      await MarketReviewFlag.create({ reviewId: review._id, storeId: review.storeId, reporterId: ctx.user._id, reason: input.reason })
    }
    catch (e) {
      if ((e as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Bạn đã báo cáo đánh giá này" })
      throw e
    }
    return { ok: true }
  }),
  replyReview: protectedProcedure.input(z.object({ reviewId: id, reply: z.string().trim().min(10).max(1200) })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id), "ORDERS")
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
const review = await MarketReview.findOneAndUpdate({ _id: input.reviewId, storeId: store._id, hidden: false, $or: [{ sellerReply: "" }, { sellerReply: { $exists: false } }] }, { $set: { sellerReply: input.reply, repliedAt: new Date(), repliedBy: ctx.user._id } }, { new: true })
    if (!review)
      throw new TRPCError({ code: "CONFLICT", message: "Đánh giá đã được trả lời hoặc không thuộc shop" })
    return { ok: true }
  }),
  myReviews: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id), "ORDERS")
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    const rows = await MarketReview.find({ storeId: store._id, hidden: false }).sort({ createdAt: -1 }).limit(100).lean()
    return rows.map(r => ({ id: String(r._id), stars: r.stars, comment: r.comment, reply: r.sellerReply || "", createdAt: r.createdAt }))
  }),
  adminReviewFlags: adminProcedure.query(async () => {
    await connectDB()
    const rows = await MarketReviewFlag.find({ status: "OPEN" }).sort({ createdAt: -1 }).limit(100).lean()
    return rows.map(r => ({ id: String(r._id), reviewId: String(r.reviewId), reason: r.reason, createdAt: r.createdAt }))
  }),
  decideReviewFlag: adminProcedure.input(z.object({ id, hide: z.boolean() })).mutation(async ({ input }) => {
    await connectDB()
const flag = await MarketReviewFlag.findOneAndUpdate({ _id: input.id, status: "OPEN" }, { $set: { status: input.hide ? "HIDDEN" : "DISMISSED" } }, { new: true })
    if (!flag)
      throw new TRPCError({ code: "CONFLICT" })
    if (input.hide)
      await MarketReview.updateOne({ _id: flag.reviewId }, { $set: { hidden: true } })
    return { ok: true }
  }),
})

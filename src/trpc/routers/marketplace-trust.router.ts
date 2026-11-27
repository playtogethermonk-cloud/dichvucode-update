import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, protectedProcedure, adminProcedure, loggedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { MarketOrder, MarketProduct, MarketStore } from "@/features/marketplace/models"
import { MarketReview, MarketReport } from "@/features/marketplace/trust-models"
import { User } from "@/models/user.model"
const id = z.string().regex(/^[a-f\d]{24}$/i)
export const marketplaceTrustRouter = createTRPCRouter({
review: protectedProcedure.input(z.object({ orderId: id, stars: z.number().int().min(1).max(5),
    comment: z.string().trim().min(10).max(1500) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.review", String(ctx.user._id)), "market review")
    await connectDB()
    const o = await MarketOrder.findOne({ _id: input.orderId, buyerId: ctx.user._id, status: "COMPLETED", paymentStatus: "CHARGED" })
    if (!o)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ được đánh giá đơn đã hoàn tất của bạn" })
    try {
await MarketReview.create({ orderId: o._id, buyerId: ctx.user._id, storeId: o.storeId, productId: o.productId, stars: input.stars,
        comment: input.comment, hidden: false })
    }
    catch (e) {
      if ((e as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Đơn hàng đã được đánh giá" })
      throw e
    }
    return { ok: true }
  }),
  storeReviews: loggedProcedure.input(z.object({ slug: z.string().min(3).max(60) })).query(async ({ input }) => {
    await connectDB()
    const store = await MarketStore.findOne({ slug: input.slug, status: "ACTIVE" }).lean()
    if (!store)
      return {
        average: 0, count: 0, distribution: [1, 2, 3, 4, 5].map(stars => ({ stars, count: 0 })), items: [] as Array<{
          id: string
          stars: number
          comment: string
          createdAt: Date
          reply: string
          repliedAt: Date | null
          buyer: null | {
            name: string
            username: string
            avatar: string
            coverUrl: string
          }
        }>
      }
    const [summary, distribution, items] = await Promise.all([MarketReview.aggregate<{
      _id: null
      average: number
      count: number
    }>([
      { $match: { storeId: store._id, hidden: false } }, { $group: { _id: null, average: { $avg: "$stars" }, count: { $sum: 1 } } }
    ]),
    MarketReview.aggregate<{
      _id: number
      count: number
    }>([{ $match: { storeId: store._id, hidden: false } }, { $group: { _id: "$stars", count: { $sum: 1 } } }]),
    MarketReview.find({ storeId: store._id, hidden: false }).sort({ createdAt: -1 }).limit(30).lean()])
    const buyers = await User.find({ _id: { $in: items.map(r => r.buyerId) } }).select("_id username fullname avatar publicCoverUrl reviewPrivacy").lean()
    const buyerMap = new Map(buyers.map(b => [String(b._id), b]))
    return {
      average: Math.round((summary[0]?.average || 0) * 10) / 10, count: summary[0]?.count || 0,
      distribution: [1, 2, 3, 4, 5].map(stars => ({ stars, count: distribution.find(d => d._id === stars)?.count || 0 })),
      items: items.map(r => {
        const u = buyerMap.get(String(r.buyerId)), publicBuyer = u && u.reviewPrivacy !== "ANONYMOUS"
        return {
          id: String(r._id), stars: r.stars, comment: r.comment, createdAt: r.createdAt,
          reply: r.sellerReply || "", repliedAt: r.repliedAt || null,
          buyer: publicBuyer ? { name: u.fullname || u.username, username: u.username, avatar: u.avatar || "", coverUrl: u.publicCoverUrl || "" } : null
        }
      })
    }
  }),
report: protectedProcedure.input(z.object({ storeId: id, productId: id.optional(),
    reason: z.string().trim().min(20).max(1500) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.report", String(ctx.user._id)), "marketplace report")
    await connectDB()
    const store = await MarketStore.findById(input.storeId)
    if (!store || store.status !== "ACTIVE")
      throw new TRPCError({ code: "NOT_FOUND" })
    if (String(store.ownerId) === String(ctx.user._id))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể báo cáo gian hàng của chính mình" })
    if (input.productId && !(await MarketProduct.exists({ _id: input.productId, storeId: store._id })))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Sản phẩm không thuộc gian hàng" })
    const recent = await MarketReport.countDocuments({ reporterId: ctx.user._id, createdAt: { $gt: new Date(Date.now() - 86400000) } })
    if (recent >= 5)
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Đã vượt giới hạn báo cáo trong ngày" })
    await MarketReport.create({ reporterId: ctx.user._id, storeId: store._id, productId: input.productId, reason: input.reason })
    return { ok: true }
  }),
})
export const adminMarketplaceTrustRouter = createTRPCRouter({
  reports: adminProcedure.input(z.object({ status: z.enum(["ALL", "OPEN", "RESOLVED", "DISMISSED"]).default("OPEN") })).query(async ({ input }) => {
    await connectDB()
    const rows = await MarketReport.find(input.status === "ALL" ? {} : { status: input.status }).sort({ createdAt: -1 }).limit(100).lean()
    return rows.map(r => ({
      id: String(r._id), productId: r.productId ? String(r.productId) : null,
      storeId: String(r.storeId), reporterId: String(r.reporterId), reason: r.reason, status: r.status,
      adminNote: r.adminNote, createdAt: r.createdAt
    }))
  }),
decideReport: adminProcedure.input(z.object({ id, action: z.enum(["DISMISS", "RESTRICT_PRODUCT", "SUSPEND_STORE"]),
    note: z.string().trim().min(12).max(1000) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.report.review", String(ctx.user._id)), "market report admin")
    await connectDB()
    const previous = await MarketReport.findOne({ _id: input.id, status: "OPEN" }).lean()
    if (!previous)
      throw new TRPCError({ code: "CONFLICT", message: "Báo cáo đã xử lý" })
    if (input.action === "RESTRICT_PRODUCT" && !previous.productId)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Báo cáo này không có sản phẩm" })
const report = await MarketReport.findOneAndUpdate({ _id: input.id, status: "OPEN" },
      { $set: { status: input.action === "DISMISS" ? "DISMISSED" : "RESOLVED", adminNote: input.note, reviewedBy: ctx.user._id } }, { new: true })
    if (!report)
      throw new TRPCError({ code: "CONFLICT", message: "Báo cáo đã xử lý" })
    if (input.action === "RESTRICT_PRODUCT") {
      await MarketProduct.updateOne({ _id: report.productId, storeId: report.storeId }, { $set: { status: "RESTRICTED" } })
    }
    if (input.action === "SUSPEND_STORE")
      await MarketStore.updateOne({ _id: report.storeId }, { $set: { status: "SUSPENDED" } })
    return { ok: true }
  }),
})

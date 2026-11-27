import { scoreSellerRisk } from "@/features/marketplace/risk-signal-policy.mjs"
import { createTRPCRouter, adminProcedure, protectedProcedure } from "../init"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { requireStoreRole } from "@/features/marketplace/extension-guards"
import { createForUser } from "@/services/notification.service"
import { MarketRiskCase } from "@/features/marketplace/risk-case-models"
import { connectDB } from "@/lib/db"
import { MarketOrder, MarketStore } from "@/features/marketplace/models"
import { MarketReport } from "@/features/marketplace/trust-models"
import { MarketVoucher, MarketVoucherRedemption } from "@/features/marketplace/voucher-models"
import { MarketAdEvent } from "@/features/marketplace/promotion-analytics-models"
const id = z.string().regex(/^[a-f0-9]{24}$/i)
const note = z.string().trim().min(12).max(2000)
const rate = (action: string, user: string) => consumeRateLimit(mutationLimiter, composeKey(action, user), "Marketplace risk management")
const view = (c: any) => ({
  id: String(c._id), storeId: String(c.storeId), priority: c.priority,
  reason: c.reason, status: c.status, sellerResponse: c.sellerResponse || "", appealText: c.appealText || "",
  resolutionNote: c.resolutionNote || "", resolvedAt: c.resolvedAt || null, createdAt: c.createdAt,
  events: (c.events || []).map((e: any) => ({ actorRole: e.actorRole, action: e.action, message: e.message, at: e.at }))
})
/** Watchlist + human-reviewed cases. No automatic bans, money movement or financial sanctions. */
export const adminMarketplaceRiskRouter = createTRPCRouter({
cases: adminProcedure.input(z.object({ status: z.enum(["ALL", "OPEN", "RESPONDED", "APPEALED", "RESOLVED",
    "DISMISSED"]).default("ALL") }).prefault({})).query(async ({ input }) => {
    await connectDB()
    const rows = await MarketRiskCase.find(input.status === "ALL" ? {} : { status: input.status }).sort({ createdAt: -1 }).limit(120).lean()
    return rows.map(view)
  }),
openCase: adminProcedure.input(z.object({ storeId: id, priority: z.enum(["REVIEW", "HIGH"]).default("REVIEW"),
    reason: note }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.risk.open", String(ctx.user._id))
    await connectDB()
    const store = await MarketStore.findOne({ _id: input.storeId, ownerType: "SELLER" }).lean()
    if (!store)
      throw new TRPCError({ code: "NOT_FOUND", message: "Gian hàng Seller không tồn tại" })
    const openCount = await MarketRiskCase.countDocuments({ storeId: store._id, status: { $in: ["OPEN", "RESPONDED", "APPEALED"] } })
    if (openCount >= 10)
      throw new TRPCError({ code: "CONFLICT", message: "Gian hàng đã có quá nhiều hồ sơ chưa giải quyết" })
    const record = await MarketRiskCase.create({
      storeId: store._id, openedBy: ctx.user._id,
priority: input.priority, reason: input.reason, status: "OPEN", events: [{ actorId: ctx.user._id, actorRole: "ADMIN",
        action: "OPEN", message: input.reason, at: new Date() }]
    })
    if (store.ownerId)
void createForUser(store.ownerId, { type: "system", title: "VNHost mở hồ sơ kiểm tra gian hàng",
        content: "Bạn có thể phản hồi tại Trung tâm Seller", link: "/seller/risk" }).catch(() => { })
    return { id: String(record._id) }
  }),
  resolveCase: adminProcedure.input(z.object({ caseId: id, decision: z.enum(["RESOLVED", "DISMISSED"]), note }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.risk.resolve", String(ctx.user._id))
    await connectDB()
    const action = input.decision === "RESOLVED" ? "RESOLVE" : "DISMISS"
    const item = await MarketRiskCase.findOneAndUpdate({ _id: input.caseId, status: { $in: ["OPEN", "RESPONDED", "APPEALED"] } }, {
      $set: { status: input.decision, resolutionNote: input.note, resolvedBy: ctx.user._id, resolvedAt: new Date() },
      $push: { events: { actorId: ctx.user._id, actorRole: "ADMIN", action, message: input.note, at: new Date() } }
    }, { new: true })
    if (!item)
      throw new TRPCError({ code: "CONFLICT", message: "Hồ sơ đã đóng hoặc không tồn tại" })
    const store = await MarketStore.findById(item.storeId).select("ownerId").lean()
    if (store?.ownerId)
void createForUser(store.ownerId, { type: "system", title: "Hồ sơ gian hàng đã được xử lý",
        content: "Xem kết luận của VNHost và quyền kháng nghị", link: "/seller/risk" }).catch(() => { })
    return { ok: true }
  }),
  buyerSignals: adminProcedure.query(async () => {
    await connectDB()
    const last24h = new Date(Date.now() - 86400000), last30days = new Date(Date.now() - 30 * 86400000)
    const [orders, voucher, referrals] = await Promise.all([
      MarketOrder.aggregate([{ $match: { createdAt: { $gte: last24h } } },
      { $group: { _id: "$buyerId", orders: { $sum: 1 }, stores: { $addToSet: "$storeId" } } },
      { $match: { orders: { $gte: 20 } } }, { $sort: { orders: -1 } }, { $limit: 100 }]),
      MarketVoucherRedemption.aggregate([{ $match: { createdAt: { $gte: last30days } } },
      { $group: { _id: "$buyerId", codes: { $addToSet: "$voucherId" } } },
      { $project: { voucherCount: { $size: "$codes" } } }, { $match: { voucherCount: { $gte: 5 } } }, { $sort: { voucherCount: -1 } }, { $limit: 100 }]),
      MarketOrder.aggregate([{ $match: { createdAt: { $gte: last30days }, referrerId: { $exists: true } } },
      { $match: { $expr: { $eq: ["$referrerId", "$buyerId"] } } },
      { $group: { _id: "$buyerId", count: { $sum: 1 } } }, { $limit: 100 }]),
    ])
    const rows = new Map<string, {
      buyerId: string
      orders24h: number
      stores24h: number
      vouchers30d: number
      selfReferralOrders: number
    }>()
    const get = (key: string) => {
      let row = rows.get(key)
      if (!row) {
        row = { buyerId: key, orders24h: 0, stores24h: 0, vouchers30d: 0, selfReferralOrders: 0 }
        rows.set(key, row)
      }
      return row
    }
    for (const r of orders) {
      const x = get(String(r._id))
      x.orders24h = r.orders
      x.stores24h = r.stores.length
    }
    for (const r of voucher)
      get(String(r._id)).vouchers30d = r.voucherCount
    for (const r of referrals)
      get(String(r._id)).selfReferralOrders = r.count
    return [...rows.values()].sort((a, b) => b.orders24h - a.orders24h || b.vouchers30d - a.vouchers30d).slice(0, 100)
  }),
  watchlist: adminProcedure.query(async () => {
    await connectDB()
    const since = new Date(Date.now() - 30 * 86400000), now = new Date(), today = new Date(Date.now() - 86400000)
    const [aggregates, reports, referral, velocity, adClicks, redemptions] = await Promise.all([
      MarketOrder.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: "$storeId", total: { $sum: 1 }, disputed: { $sum: { $cond: [{ $eq: ["$status", "DISPUTED"] }, 1, 0] } },
            overdue: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "AWAITING_SELLER"] }, { $lt: ["$deadlineAt", now] }] }, 1, 0] } },
            refunded: { $sum: { $cond: [{ $eq: ["$status", "REFUNDED"] }, 1, 0] } }
          }
        },
        { $sort: { overdue: -1, disputed: -1 } }, { $limit: 2000 },
      ]),
      MarketReport.aggregate([{ $match: { status: "OPEN" } }, { $group: { _id: "$storeId", count: { $sum: 1 } } }]),
      MarketOrder.aggregate([{ $match: { createdAt: { $gte: since }, referrerId: { $exists: true } } },
      { $match: { $expr: { $or: [{ $eq: ["$referrerId", "$buyerId"] }, { $eq: ["$referrerId", "$sellerId"] }] } } },
      { $group: { _id: "$storeId", count: { $sum: 1 } } }]),
      MarketOrder.aggregate([{ $match: { createdAt: { $gte: today } } }, { $group: { _id: { storeId: "$storeId", buyerId: "$buyerId" }, count: { $sum: 1 } } },
      { $match: { count: { $gte: 30 } } }, { $group: { _id: "$_id.storeId", buyers: { $sum: 1 } } }]),
      MarketAdEvent.aggregate([{ $match: { createdAt: { $gte: since }, kind: "CLICK" } },
      { $group: { _id: { storeId: "$storeId", viewerId: "$viewerId" }, clicks: { $sum: 1 } } },
      { $group: { _id: "$_id.storeId", clicks: { $sum: "$clicks" }, viewers: { $sum: 1 } } }]),
      MarketVoucherRedemption.find({ createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(10000).select("voucherId buyerId").lean(),
    ])
    const reportMap = new Map<string, number>(reports.map(r => [String(r._id), Number(r.count)]))
    const stats = new Map<string, {
      total: number
      disputed: number
      overdue: number
      refunded: number
    }>(aggregates.map(r => [String(r._id),
    { total: Number(r.total), disputed: Number(r.disputed), overdue: Number(r.overdue), refunded: Number(r.refunded) }]))
    const refMap = new Map(referral.map(r => [String(r._id), Number(r.count)]))
    const velocityMap = new Map(velocity.map(r => [String(r._id), Number(r.buyers)]))
    const clicksMap = new Map(adClicks.map(r => [String(r._id), { clicks: Number(r.clicks), viewers: Number(r.viewers) }]))
    const vouchers = await MarketVoucher.find({ _id: { $in: redemptions.map(r => r.voucherId) } }).select("_id storeId").lean()
    const voucherStore = new Map(vouchers.map(v => [String(v._id), String(v.storeId)]))
    const usage = new Map<string, Set<string>>()
    for (const r of redemptions) {
      const storeId = voucherStore.get(String(r.voucherId))
      if (!storeId)
        continue
      const key = storeId + ":" + String(r.buyerId)
      const codes = usage.get(key) || new Set<string>()
      codes.add(String(r.voucherId))
      usage.set(key, codes)
    }
    const voucherPatterns = new Map<string, number>()
    for (const [key, codes] of usage)
      if (codes.size >= 5) {
        const storeId = key.split(":")[0]
        voucherPatterns.set(storeId, (voucherPatterns.get(storeId) || 0) + 1)
      }
    const ids = [...new Set([...aggregates.map(r => String(r._id)), ...reports.map(r => String(r._id)),
    ...refMap.keys(), ...velocityMap.keys(), ...voucherPatterns.keys(), ...clicksMap.keys()])]
    const shops = await MarketStore.find({ _id: { $in: ids }, ownerType: "SELLER" }).select("_id name slug status").lean()
    return shops.map(store => {
      const s = stats.get(String(store._id)), total = s?.total || 0, disputed = s?.disputed || 0, overdue = s?.overdue || 0, refunded = s?.refunded || 0
      const openReports = reportMap.get(String(store._id)) || 0
      const referralAnomalies = refMap.get(String(store._id)) || 0
      const highVelocityBuyers = velocityMap.get(String(store._id)) || 0
      const voucherPatternBuyers = voucherPatterns.get(String(store._id)) || 0
      const adTraffic = clicksMap.get(String(store._id))
      const adClickConcentration = adTraffic && adTraffic.clicks >= 40 && adTraffic.viewers <= 3 ? 1 : 0
      const risk = scoreSellerRisk({
        total, disputed, refunded, overdue, openReports,
        referralAnomalies, highVelocityBuyers, voucherPatternBuyers, adClickConcentration
      })
      return {
        id: String(store._id), slug: store.slug, name: store.name, status: store.status,
        total, disputed, refunded, overdue, openReports, referralAnomalies, highVelocityBuyers, voucherPatternBuyers, adClickConcentration, ...risk
      }
    }).filter(r => r.reasons.length).sort((a, b) => b.score - a.score || b.overdue - a.overdue || b.openReports - a.openReports).slice(0, 100)
  }),
})
/** Seller may reply to and appeal human-review cases, even when their shop is suspended.
 * These actions have no side effects on funds, orders, or store status.
 */
export const sellerMarketplaceRiskRouter = createTRPCRouter({
  myCases: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id))
    const items = await MarketRiskCase.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(100).lean()
    return items.map(view)
  }),
  respondCase: protectedProcedure.input(z.object({ caseId: id, response: note }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.risk.seller.respond", String(ctx.user._id))
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ chủ shop được giải trình hồ sơ" })
    const item = await MarketRiskCase.findOneAndUpdate({ _id: input.caseId, storeId: store._id, status: "OPEN" }, {
      $set: { status: "RESPONDED", sellerResponse: input.response },
      $push: { events: { actorId: ctx.user._id, actorRole: "SELLER", action: "RESPOND", message: input.response, at: new Date() } }
    }, { new: true })
    if (!item)
      throw new TRPCError({ code: "CONFLICT", message: "Hồ sơ đã phản hồi hoặc không tồn tại" })
    return { ok: true }
  }),
  appealCase: protectedProcedure.input(z.object({ caseId: id, appeal: note }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.risk.seller.appeal", String(ctx.user._id))
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ chủ shop được kháng nghị" })
    const sevenDays = new Date(Date.now() - 7 * 86400000)
    const item = await MarketRiskCase.findOneAndUpdate({
      _id: input.caseId, storeId: store._id,
      status: { $in: ["RESOLVED", "DISMISSED"] }, resolvedAt: { $gte: sevenDays }, appealText: { $in: [null, ""] }
    }, {
      $set: { status: "APPEALED", appealText: input.appeal },
      $push: { events: { actorId: ctx.user._id, actorRole: "SELLER", action: "APPEAL", message: input.appeal, at: new Date() } }
    }, { new: true })
    if (!item)
      throw new TRPCError({ code: "CONFLICT", message: "Hết hạn kháng nghị hoặc hồ sơ đã kháng nghị" })
    return { ok: true }
  }),
})

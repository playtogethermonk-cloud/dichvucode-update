import { z } from "zod"
import { createTRPCRouter, protectedProcedure, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { MarketProduct, MarketOrder, MarketStore } from "@/features/marketplace/models"
import { MarketProductView } from "@/features/marketplace/analytics-models"
import { MarketFunnelEvent, MarketAdEvent, MarketAdConversion } from "@/features/marketplace/promotion-analytics-models"
import { MarketPromotionRequest } from "@/features/marketplace/promotion-models"
import { requireStoreRole } from "@/features/marketplace/extension-guards"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { TRPCError } from "@trpc/server"
const id = z.string().regex(/^[a-f\d]{24}$/i)
const timeWindow = z.union([z.literal(7), z.literal(30), z.literal(90)])
const sinceDays = (days: number) => new Date(Date.now() - days * 86400000)
const mapById = (rows: any[]) => new Map<string, any>(rows.map(r => [String(r._id), r]))
export const marketplaceAnalyticsRouter = createTRPCRouter({
  recordProductView: protectedProcedure.input(z.object({ productId: id }).strict()).mutation(async ({ ctx, input }) => {
    const userId = String(ctx.user._id)
    await consumeRateLimit(mutationLimiter, composeKey("market.product.view." + input.productId, userId), "product view")
    await connectDB()
    const product = await MarketProduct.findOne({ _id: input.productId, status: "ACTIVE" }).select("_id storeId ownerId").lean()
    if (!product || String(product.ownerId) === userId)
      return { ok: true }
    if (!await MarketStore.exists({ _id: product.storeId, status: "ACTIVE" }))
      return { ok: true }
    const day = new Date().toISOString().slice(0, 10)
await MarketProductView.updateOne({ productId: product._id, viewerId: ctx.user._id, day }, { $setOnInsert: { productId: product._id,
      storeId: product.storeId, viewerId: ctx.user._id, day } }, { upsert: true })
    return { ok: true }
  }),
  /** Authenticated funnel event, deduplicated per product/buyer/action/day.
   * This records intent, NOT a completed payment and NOT a true session-level conversion.
   */
recordFunnelEvent: protectedProcedure.input(z.object({ productId: id, kind: z.enum(["CART_ADD",
    "CHECKOUT_START"]) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.funnel." + input.kind + "." + input.productId, String(ctx.user._id)), "marketplace funnel")
    await connectDB()
    const product = await MarketProduct.findOne({ _id: input.productId, status: "ACTIVE" }).select("_id storeId ownerId").lean()
    if (!product || String(product.ownerId) === String(ctx.user._id))
      return { recorded: false }
    const day = new Date().toISOString().slice(0, 10)
await MarketFunnelEvent.updateOne({ productId: product._id, viewerId: ctx.user._id, kind: input.kind, day },
      { $setOnInsert: { productId: product._id, storeId: product.storeId, viewerId: ctx.user._id, kind: input.kind, day } }, { upsert: true })
    return { recorded: true }
  }),
  sellerProductAnalytics: protectedProcedure.input(z.object({ days: timeWindow.default(30) }).prefault({})).query(async ({ ctx, input }) => {
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    if (!store)
      throw new TRPCError({ code: "FORBIDDEN" })
    const since = sinceDays(input.days)
    const [views, funnel, orders, products] = await Promise.all([
      MarketProductView.aggregate([{ $match: { storeId: store._id, createdAt: { $gte: since } } }, { $group: { _id: "$productId", views: { $sum: 1 } } }]),
      MarketFunnelEvent.aggregate([{ $match: { storeId: store._id, createdAt: { $gte: since } } },
      { $group: { _id: { productId: "$productId", kind: "$kind" }, count: { $sum: 1 } } }]),
      MarketOrder.aggregate([{ $match: { storeId: store._id, createdAt: { $gte: since } } },
      {
        $group: {
          _id: "$productId", placedOrders: { $sum: 1 }, completedOrders: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } },
          refundedOrders: { $sum: { $cond: [{ $eq: ["$status", "REFUNDED"] }, 1, 0] } },
          soldUnits: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, "$quantity", 0] } },
          completedValue: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, "$total", 0] } },
          refundedValue: { $sum: { $ifNull: ["$refundedAmount", 0] } }
        }
      }]),
      MarketProduct.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(5000).select("_id name status").lean(),
    ])
    const byViews = mapById(views), byOrders = mapById(orders)
    const funnelById = new Map<string, Record<string, number>>()
    for (const row of funnel) {
      const key = String(row._id.productId)
      const item = funnelById.get(key) || {}
      item[row._id.kind] = row.count
      funnelById.set(key, item)
    }
    return products.map(p => {
      const key = String(p._id), v = byViews.get(key)?.views || 0, o = byOrders.get(key), f = funnelById.get(key) || {}
      const placed = o?.placedOrders || 0, completed = o?.completedOrders || 0
      return {
        id: key, name: p.name, status: p.status, authenticatedViews: v,
        cartAdds: f.CART_ADD || 0, checkoutStarts: f.CHECKOUT_START || 0,
        placedOrders: placed, completedOrders: completed, refundedOrders: o?.refundedOrders || 0,
        soldUnits: o?.soldUnits || 0, revenue: o?.completedValue || 0, refundedValue: o?.refundedValue || 0,
        // Counts are NOT a session cohort; explicitly an indicative, not causal, ratio.
        indicativeOrderRate: v ? Number((placed * 100 / v).toFixed(2)) : null
      }
    }).filter(x => x.authenticatedViews > 0 || x.placedOrders > 0 || x.cartAdds > 0 || x.checkoutStarts > 0)
      .sort((a, b) => b.revenue - a.revenue || b.authenticatedViews - a.authenticatedViews).slice(0, 500)
  }),
  /** Admin-only operational view. Financial numbers here are order totals, not bank deposits. */
  adminOverview: adminProcedure.input(z.object({ days: timeWindow.default(30) }).prefault({})).query(async ({ input }) => {
    await connectDB()
    const since = sinceDays(input.days)
    const [orders, views, funnel, ads, flatAds, attribution] = await Promise.all([
      MarketOrder.aggregate([{ $match: { createdAt: { $gte: since } } }, {
        $group: {
          _id: "$storeId", placed: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } },
          refunded: { $sum: { $cond: [{ $eq: ["$status", "REFUNDED"] }, 1, 0] } },
          gross: { $sum: "$total" }, refundAmount: { $sum: { $ifNull: ["$refundedAmount", 0] } }
        }
      }, { $limit: 5000 }]),
      MarketProductView.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: "$storeId", views: { $sum: 1 } } }]),
MarketFunnelEvent.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: { storeId: "$storeId", kind: "$kind" },
        count: { $sum: 1 } } }]),
      MarketAdEvent.aggregate([{ $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: "$storeId", spend: { $sum: "$billedVnd" },
          impressions: { $sum: { $cond: [{ $eq: ["$kind", "IMPRESSION"] }, 1, 0] } },
          clicks: { $sum: { $cond: [{ $eq: ["$kind", "CLICK"] }, 1, 0] } }
        }
      }]),
      MarketPromotionRequest.aggregate([{
        $match: {
          type: "SPONSORED_PRODUCT", billingMode: { $in: ["FLAT_DAY", null] },
          reviewedAt: { $gte: since }, status: { $in: ["ACTIVE", "EXPIRED", "RENEWED", "CANCELLED"] }
        }
      },
      { $group: { _id: "$storeId", amount: { $sum: { $subtract: ["$amount", { $ifNull: ["$refundAmount", 0] }] } }, campaigns: { $sum: 1 } } }]),
MarketAdConversion.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: "$storeId", conversions: { $sum: 1 },
        attributedOrderValue: { $sum: "$orderTotal" } } }]),
    ])
    const orderMap = mapById(orders), viewMap = mapById(views), adMap = mapById(ads), flatMap = mapById(flatAds), convMap = mapById(attribution)
    const funnelMap = new Map<string, Record<string, number>>()
    for (const f of funnel) {
      const key = String(f._id.storeId), row = funnelMap.get(key) || {}
      row[f._id.kind] = f.count
      funnelMap.set(key, row)
    }
    const ids = [...new Set([...orderMap.keys(), ...viewMap.keys(), ...funnelMap.keys(), ...adMap.keys(), ...flatMap.keys()])]
    const shops = await MarketStore.find({ _id: { $in: ids } }).select("_id name slug ownerType status").lean()
    const results = shops.map(s => {
      const key = String(s._id), o = orderMap.get(key), a = adMap.get(key), flat = flatMap.get(key), c = convMap.get(key), f = funnelMap.get(key) || {}
      return {
        storeId: key, name: s.name, slug: s.slug, type: s.ownerType, status: s.status,
        views: viewMap.get(key)?.views || 0, cartAdds: f.CART_ADD || 0, checkoutStarts: f.CHECKOUT_START || 0,
        placed: o?.placed || 0, completed: o?.completed || 0, refunded: o?.refunded || 0,
        orderValue: o?.gross || 0, refundAmount: o?.refundAmount || 0,
        adCampaigns: flat?.campaigns || 0, adCost: (a?.spend || 0) + (flat?.amount || 0), adImpressions: a?.impressions || 0, adClicks: a?.clicks || 0,
        attributedOrders: c?.conversions || 0, attributedOrderValue: c?.attributedOrderValue || 0
      }
    }).sort((a, b) => b.orderValue - a.orderValue).slice(0, 300)
    return {
      days: input.days, stores: results, totals: results.reduce((sum, r) => ({
        placed: sum.placed + r.placed, completed: sum.completed + r.completed, refunded: sum.refunded + r.refunded,
        views: sum.views + r.views, cartAdds: sum.cartAdds + r.cartAdds, checkoutStarts: sum.checkoutStarts + r.checkoutStarts,
        orderValue: sum.orderValue + r.orderValue, refundAmount: sum.refundAmount + r.refundAmount,
        adCost: sum.adCost + r.adCost, attributedOrders: sum.attributedOrders + r.attributedOrders,
      }), { placed: 0, completed: 0, refunded: 0, views: 0, cartAdds: 0, checkoutStarts: 0, orderValue: 0, refundAmount: 0, adCost: 0, attributedOrders: 0 })
    }
  }),
})

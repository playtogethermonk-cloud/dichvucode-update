import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { MarketProduct, MarketStore } from "@/features/marketplace/models"
import { MarketOperationAudit } from "@/features/marketplace/v4-models"
import { withMarketTransaction } from "@/features/marketplace/finance"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"

const oid = z.string().regex(/^[a-f0-9]{24}$/i)
const paging = z.object({ page: z.number().int().min(1).max(10000).default(1), search: z.string().trim().max(80).default("") })
const reason = z.string().trim().min(10).max(1000)
const safeSearch = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export const adminMarketplaceCatalogRouter = createTRPCRouter({
  stores: adminProcedure.input(paging.extend({
    status: z.enum(["ALL", "ACTIVE", "SUSPENDED", "CLOSED"]).default("ALL"),
  })).query(async ({ input }) => {
    await connectDB()
    const filter: Record<string, unknown> = { ...(input.status === "ALL" ? {} : { status: input.status }) }
    if (input.search) filter.$or = [
      { name: { $regex: safeSearch(input.search), $options: "i" } },
      { slug: { $regex: safeSearch(input.search), $options: "i" } },
    ]
    const [items, total] = await Promise.all([
      MarketStore.find(filter).sort({ createdAt: -1 }).skip((input.page - 1) * 20).limit(20).lean(),
      MarketStore.countDocuments(filter),
    ])
    return { total, items: items.map(s => ({
      id: String(s._id), name: s.name, slug: s.slug, category: s.category,
      ownerType: s.ownerType, ownerId: s.ownerId ? String(s.ownerId) : null,
      status: s.status, acceptingOrders: s.acceptingOrders !== false,
      createdAt: s.createdAt,
    })) }
  }),
  products: adminProcedure.input(paging.extend({
    status: z.enum(["ALL", "ACTIVE", "PAUSED", "RESTRICTED", "DELETED"]).default("ALL"),
  })).query(async ({ input }) => {
    await connectDB()
    const filter: Record<string, unknown> = { ...(input.status === "ALL" ? {} : { status: input.status }) }
    if (input.search) filter.$or = [
      { name: { $regex: safeSearch(input.search), $options: "i" } },
      { slug: { $regex: safeSearch(input.search), $options: "i" } },
    ]
    const [items, total] = await Promise.all([
      MarketProduct.find(filter).sort({ createdAt: -1 }).skip((input.page - 1) * 20).limit(20).lean(),
      MarketProduct.countDocuments(filter),
    ])
    const stores = await MarketStore.find({ _id: { $in: items.map(p => p.storeId) } }).select("_id name slug status").lean()
    const storeMap = new Map(stores.map(s => [String(s._id), { name: s.name, slug: s.slug, status: s.status }]))
    return { total, items: items.map(p => ({
      id: String(p._id), name: p.name, slug: p.slug, category: p.category,
      price: p.price, ownerType: p.ownerType, deliveryMode: p.deliveryMode,
      status: p.status, store: storeMap.get(String(p.storeId)) || null,
      createdAt: p.createdAt,
    })) }
  }),
  setStoreStatus: adminProcedure.input(z.object({ id: oid, action: z.enum(["SUSPEND", "REOPEN"]), reason })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.admin.store.moderate", String(ctx.user._id)), "store moderation")
    await connectDB()
    return withMarketTransaction(async session => {
      const expected = input.action === "SUSPEND" ? "ACTIVE" : "SUSPENDED"
      const target = input.action === "SUSPEND" ? "SUSPENDED" : "ACTIVE"
      // Never suspend the system-owned VNHost store from the Seller moderation screen.
      const shop = await MarketStore.findOneAndUpdate({ _id: input.id, ownerType: "SELLER", status: expected }, {
        $set: { status: target },
      }, { new: true, session, runValidators: true })
      if (!shop) throw new TRPCError({ code: "CONFLICT", message: "Gian hàng không ở trạng thái phù hợp, hoặc thuộc hệ thống." })
      await MarketOperationAudit.create([{
        actorId: ctx.user._id, entityType: "STORE", entityId: shop._id, storeId: shop._id,
        action: input.action === "SUSPEND" ? "ADMIN_SUSPEND_STORE" : "ADMIN_REOPEN_STORE",
        before: { status: expected }, after: { status: target, reason: input.reason },
      }], { session })
      return { ok: true }
    })
  }),
  moderateProduct: adminProcedure.input(z.object({ id: oid, action: z.enum(["RESTRICT", "UNRESTRICT"]), reason })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.admin.product.moderate", String(ctx.user._id)), "product moderation")
    await connectDB()
    return withMarketTransaction(async session => {
      // Unrestrict to PAUSED, not ACTIVE: only the Seller decides when to re-list.
      const allowed = input.action === "RESTRICT" ? ["ACTIVE", "PAUSED"] : ["RESTRICTED"]
      const target = input.action === "RESTRICT" ? "RESTRICTED" : "PAUSED"
      const product = await MarketProduct.findOneAndUpdate({ _id: input.id, ownerType: "SELLER", status: { $in: allowed } }, {
        $set: { status: target },
      }, { new: true, session, runValidators: true })
      if (!product) throw new TRPCError({ code: "CONFLICT", message: "Sản phẩm không phù hợp để kiểm duyệt hoặc là hàng VNHost Official." })
      await MarketOperationAudit.create([{
        actorId: ctx.user._id, entityType: "PRODUCT", entityId: product._id, storeId: product.storeId,
        action: input.action === "RESTRICT" ? "ADMIN_RESTRICT_PRODUCT" : "ADMIN_UNRESTRICT_PRODUCT",
        after: { status: target, reason: input.reason },
      }], { session })
      return { ok: true }
    })
  }),
})

import { hasPremiumSeller } from "@/features/marketplace/promotion-access"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, protectedProcedure, loggedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { getExtraFlags, requireExtraEnabled, requireStoreRole } from "@/features/marketplace/extension-guards"
import { getMarketplaceFlags, canBuyFromStore } from "@/features/marketplace/visibility"
import { checkoutMarketCart } from "@/features/marketplace/cart"
import { MarketBundle } from "@/features/marketplace/bundle-models"
import { MarketProduct, MarketStore, MarketStock } from "@/features/marketplace/models"
import { discountVoucherUnit } from "@/features/marketplace/voucher-policy.mjs"
import { effectiveMarketPrice } from "@/features/marketplace/extension-policies.mjs"
const id = z.string().regex(/^[0-9a-f]{24}$/i)
const shape = z.object({
  name: z.string().trim().min(5).max(120), description: z.string().trim().max(600).default(""),
  productIds: z.array(id).min(2).max(5),
  discountPercent: z.number().int().min(0).max(20).default(0), maxUses: z.number().int().min(1).max(10000).default(10000)
}).strict()
async function linkedProducts(storeId: unknown, productIds: string[]) {
  const products = await MarketProduct.find({
    _id: { $in: productIds }, storeId, status: "ACTIVE",
    deliveryMode: { $in: ["MANUAL", "INSTANT_STOCK"] }
  }).lean()
  if (products.length !== productIds.length)
    throw new TRPCError({ code: "CONFLICT", message: "Một số sản phẩm trong combo không còn bán" })
  return productIds.map(pid => products.find(p => String(p._id) === pid)!)
}
export const marketplaceBundlesRouter = createTRPCRouter({
  myBundles: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    const bundleLimit = await hasPremiumSeller(store._id) ? 100 : 30
    const list = await MarketBundle.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(bundleLimit).lean()
    return list.map(b => ({
      id: String(b._id), name: b.name, description: b.description,
      active: b.active, discountPercent: b.discountPercent ?? 0, maxUses: b.maxUses ?? 10000, usedCount: b.usedCount ?? 0,
      productIds: b.productIds.map(String), createdAt: b.createdAt
    }))
  }),
  create: protectedProcedure.input(shape).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.bundle.create", String(ctx.user._id)), "seller bundle")
    await connectDB()
    await requireExtraEnabled("sellerBundles")
    const { store } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    if (store.status !== "ACTIVE")
      throw new TRPCError({ code: "FORBIDDEN", message: "Shop chưa hoạt động" })
    if (new Set(input.productIds).size !== input.productIds.length)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Combo không được chứa sản phẩm trùng" })
    const items = await linkedProducts(store._id, input.productIds)
    if (input.discountPercent > 0 && items.every(p => discountVoucherUnit(effectiveMarketPrice(p), input.discountPercent) === effectiveMarketPrice(p)))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Giá sản phẩm hiện tại quá thấp, giảm combo sẽ không tạo ưu đãi thực" })
    const bundleLimit = await hasPremiumSeller(store._id) ? 100 : 30
    if (await MarketBundle.countDocuments({ storeId: store._id }) >= bundleLimit)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Gian hàng tối đa ${bundleLimit} combo` })
    const bundle = await MarketBundle.create({
      storeId: store._id, sellerId: store.ownerId,
      name: input.name, description: input.description, productIds: input.productIds,
      discountPercent: input.discountPercent, maxUses: input.maxUses, active: true
    })
    return { id: String(bundle._id) }
  }),
  setActive: protectedProcedure.input(z.object({ bundleId: id, active: z.boolean() }).strict()).mutation(async ({ ctx, input }) => {
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    const changed = await MarketBundle.updateOne({ _id: input.bundleId, storeId: store._id }, { $set: { active: input.active } })
    if (!changed.matchedCount)
      throw new TRPCError({ code: "NOT_FOUND" })
    return { ok: true }
  }),
  storeBundles: loggedProcedure.input(z.object({ storeId: id }).strict()).query(async ({ input }) => {
    await connectDB()
    const flags = await getMarketplaceFlags()
    if (!flags.marketplaceEnabled || !flags.sellerDiscoveryEnabled || !(await getExtraFlags()).sellerBundles)
      return []
    const store = await MarketStore.findOne({ _id: input.storeId, ownerType: "SELLER", status: "ACTIVE" }).lean()
    if (!store)
      return []
    const bundleLimit = await hasPremiumSeller(store._id) ? 100 : 30
    const bundles = await MarketBundle.find({ storeId: store._id, active: true }).sort({ createdAt: -1 }).limit(bundleLimit).lean()
    const results = []
    for (const b of bundles) {
      try {
        const products = await linkedProducts(store._id, b.productIds.map(String))
        const available = await Promise.all(products.map(p => p.deliveryMode === "INSTANT_STOCK" ?
          MarketStock.countDocuments({ productId: p._id, status: "AVAILABLE" }) : Promise.resolve(1)))
        const percent = b.discountPercent ?? 0
        const originalTotal = products.reduce((sum, p) => sum + effectiveMarketPrice(p), 0)
const discountedTotal = products.reduce((sum, p) => sum + (percent ? discountVoucherUnit(effectiveMarketPrice(p), percent) : effectiveMarketPrice(p)), 0)
        results.push({
          id: String(b._id), name: b.name, description: b.description,
          available: available.every(x => x > 0) && store.acceptingOrders !== false &&
            (percent === 0 || (b.usedCount ?? 0) < (b.maxUses ?? 10000)),
          discountPercent: percent, remaining: percent ? Math.max(0, (b.maxUses ?? 10000) - (b.usedCount ?? 0)) : null,
          originalTotal, total: discountedTotal,
          items: products.map(p => ({ id: String(p._id), slug: p.slug, name: p.name, price: effectiveMarketPrice(p) }))
        })
      }
      catch { /* Hide inactive/invalid bundle, never show imaginary products */ }
    }
    return results
  }),
  buy: protectedProcedure.input(z.object({ bundleId: id, idempotencyKey: z.uuid() }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.bundle.buy", String(ctx.user._id)), "bundle purchase")
    await connectDB()
    await requireExtraEnabled("sellerBundles")
    const bundle = await MarketBundle.findOne({ _id: input.bundleId, active: true }).lean()
    if (!bundle)
      throw new TRPCError({ code: "NOT_FOUND" })
    const store = await MarketStore.findOne({ _id: bundle.storeId, ownerType: "SELLER", status: "ACTIVE", acceptingOrders: { $ne: false } }).lean()
    if (!store || !canBuyFromStore(await getMarketplaceFlags(), "SELLER"))
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gian hàng chưa nhận đơn" })
    const ids = bundle.productIds.map(String)
    if (new Set(ids).size !== ids.length)
      throw new TRPCError({ code: "CONFLICT", message: "Combo có hàng trùng" })
    await linkedProducts(store._id, ids)
return checkoutMarketCart(ctx.user._id, input.idempotencyKey, ids.map(productId => ({ productId, quantity: 1 })), "", "", "", (bundle.discountPercent ?? 0) > 0 ? String(bundle._id) : "")
  }),
})

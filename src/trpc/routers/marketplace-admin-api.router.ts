import { z } from "zod"
import { User } from "@/models/user.model"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { encryptValue } from "@/lib/encryption"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { MarketSupplier, readShopclone7, validateSupplierOrigin } from "@/features/marketplace/supplier"
import { MarketSupplierMapping, MarketSupplierAttempt, parseRemoteProducts, finalizeConfirmedPurchase } from "@/features/marketplace/supplier-purchase"
import { MarketProduct, MarketStore, MarketOrder } from "@/features/marketplace/models"
import { ensureOfficialMarketStore } from "@/features/marketplace/official-store"
import { syncSupplierListings } from "@/features/marketplace/supplier-sync"
import { assertPublicSupplierHost } from "@/features/marketplace/supplier-network.mjs"
import { encryptValue as encryptDelivery } from "@/lib/encryption"
import { withMarketTransaction } from "@/features/marketplace/finance"
const id = z.string().regex(/^[a-f\d]{24}$/i)
export const adminMarketplaceApiRouter = createTRPCRouter({
  list: adminProcedure.query(async () => {
    await connectDB()
    const rows = await MarketSupplier.find({}).sort({ createdAt: -1 }).lean()
    return rows.map(s => ({
      id: String(s._id),
      name: s.name, origin: s.origin, active: s.active
    }))
  }),
  testConnection: adminProcedure.input(z.object({
    origin: z.string().url().max(255),
    apiKey: z.string().trim().min(8).max(1000)
  })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.admin.supplier.test", String(ctx.user._id)), "supplier test")
    const origin = validateSupplierOrigin(input.origin)
    await assertPublicSupplierHost(origin)
    const sample = { origin, encryptedApiKey: encryptValue(input.apiKey) } as import("@/features/marketplace/supplier").IMarketSupplier
    const data = await readShopclone7(sample, "profile.php")
    return { ok: true, balance: Number(data.data?.money ?? 0) }
  }),
  update: adminProcedure.input(z.object({
    id, name: z.string().trim().min(3).max(100).optional(),
    origin: z.string().url().max(255).optional(), apiKey: z.string().trim().min(8).max(1000).optional()
  })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.admin.supplier.update", String(ctx.user._id)), "supplier update")
    await connectDB()
    const changes: Record<string, unknown> = { updatedBy: ctx.user._id }
    if (input.name !== undefined)
      changes.name = input.name
    if (input.origin !== undefined) {
      const origin = validateSupplierOrigin(input.origin)
      await assertPublicSupplierHost(origin)
      changes.origin = origin
    }
    if (input.apiKey !== undefined)
      changes.encryptedApiKey = encryptValue(input.apiKey)
    const updated = await MarketSupplier.findByIdAndUpdate(input.id, { $set: changes }, { new: true })
    if (!updated)
      throw new TRPCError({ code: "NOT_FOUND" })
    return { ok: true }
  }),
  add: adminProcedure.input(z.object({
    name: z.string().trim().min(3).max(100), origin: z.string().url().max(255),
    apiKey: z.string().trim().min(8).max(1000)
  })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.admin.supplier", String(ctx.user._id)), "supplier create")
    await connectDB()
    const origin = validateSupplierOrigin(input.origin)
    await assertPublicSupplierHost(origin)
    const supplier = await MarketSupplier.create({
      name: input.name, origin, encryptedApiKey: encryptValue(input.apiKey), active: true,
      createdBy: ctx.user._id, updatedBy: ctx.user._id
    })
    return { id: String(supplier._id) }
  }),
  setActive: adminProcedure.input(z.object({ id, active: z.boolean() })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const s = await MarketSupplier.findByIdAndUpdate(input.id, { $set: { active: input.active, updatedBy: ctx.user._id } }, { new: true })
    if (!s)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (!input.active) {
      const maps = await MarketSupplierMapping.find({ supplierId: s._id, active: true }).select("productId").lean()
      await MarketSupplierMapping.updateMany({ supplierId: s._id }, { $set: { active: false } })
      if (maps.length)
        await MarketProduct.updateMany({ _id: { $in: maps.map(m => m.productId) } }, { $set: { status: "PAUSED" } })
    }
    return { ok: true }
  }),
  profile: adminProcedure.input(z.object({ id })).query(async ({ input }) => {
    await connectDB()
    const supplier = await MarketSupplier.findOne({ _id: input.id, active: true }).select("+encryptedApiKey")
    if (!supplier)
      throw new TRPCError({ code: "NOT_FOUND" })
    const data = await readShopclone7(supplier, "profile.php")
    return { status: "success", balance: Number(data.data?.money ?? 0) }
  }),
  preview: adminProcedure.input(z.object({ id })).query(async ({ input }): Promise<Array<{
    name: string
    products: Array<{ id: string; name: string; price: number; stock: number }>
  }>> => {
    await connectDB()
    const supplier = await MarketSupplier.findOne({ _id: input.id, active: true }).select("+encryptedApiKey")
    if (!supplier)
      throw new TRPCError({ code: "NOT_FOUND" })
    const data = await readShopclone7(supplier, "products.php")
    const cats = Array.isArray(data.categories) ? data.categories : []
    return cats.slice(0, 50).map((c: any) => ({
      name: String(c.name || "").slice(0, 100),
      products: (Array.isArray(c.products) ? c.products : []).slice(0, 100).map((p: any) => ({
        id: String(p.id || "").slice(0, 60),
        name: String(p.name || "").slice(0, 160), price: Number(p.price || 0), stock: Number(p.amount || 0)
      }))
    }))
  }),
  listings: adminProcedure.query(async () => {
    await connectDB()
    const links = await MarketSupplierMapping.find({}).sort({ createdAt: -1 }).limit(300).lean()
    const products = await MarketProduct.find({ _id: { $in: links.map(l => l.productId) } }).lean()
    const names = new Map(products.map(p => [String(p._id), p]))
    return links.map(l => ({
      id: String(l._id), productId: String(l.productId), supplierId: String(l.supplierId), remoteProductId: l.remoteProductId,
      name: names.get(String(l.productId))?.name || "", price: names.get(String(l.productId))?.price || 0,
      status: names.get(String(l.productId))?.status || "PAUSED", stock: l.remoteStock, sourcePrice: l.sourcePrice,
      maxSourcePrice: l.maxSourcePrice, active: l.active, lastSyncedAt: l.lastSyncedAt
    }))
  }),
  importProduct: adminProcedure.input(z.object({
    supplierId: id, remoteProductId: z.string().trim().min(1).max(100), markupBps: z.number().int().min(100).max(100000),
    maxSourcePrice: z.number().int().min(1).max(1000000000)
  })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.admin.import", String(ctx.user._id)), "api import")
    await connectDB()
    const supplier = await MarketSupplier.findOne({ _id: input.supplierId, active: true }).select("+encryptedApiKey")
    if (!supplier)
      throw new TRPCError({ code: "NOT_FOUND", message: "Nguồn API không hoạt động" })
    const list = parseRemoteProducts(await readShopclone7(supplier, "products.php"))
    const remote = list.find(p => p.id === input.remoteProductId)
    if (!remote || remote.price <= 0 || remote.price > input.maxSourcePrice)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Sản phẩm nguồn không tồn tại hoặc vượt giá vốn tối đa" })
    if (await MarketSupplierMapping.exists({ supplierId: supplier._id, remoteProductId: remote.id }))
      throw new TRPCError({ code: "CONFLICT", message: "Sản phẩm API này đã được nhập" })
    // Platform-owned shop: multiple Admins can operate the same official inventory.
    const official = await ensureOfficialMarketStore()
    if (official.status !== "ACTIVE")
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gian hàng chính thức đang tạm ngừng" })
    const price = Math.max(1000, Math.ceil(remote.price * (10000 + input.markupBps) / 10000))
    if (!Number.isSafeInteger(price))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Giá bán quá lớn" })
    const productId = new (await import("mongoose")).Types.ObjectId()
    const slug = `shopclone7-${remote.id.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 35)}-${String(productId).slice(-8)}`
    const product = await MarketProduct.create({
      _id: productId, storeId: official._id, ownerId: official._id, slug,
name: remote.name || `Sản phẩm ${remote.id}`, category: remote.category, description: (remote.description || "Tài nguyên MMO do VNHost cung cấp qua nhà cung cấp đã cấu hình.").slice(0, 4900),
      price, deliveryMode: "SUPPLIER_API", manualHours: 24, status: "PAUSED"
    })
    try {
      await MarketSupplierMapping.create({
        productId: product._id, supplierId: supplier._id, remoteProductId: remote.id,
sourcePrice: remote.price, maxSourcePrice: input.maxSourcePrice, markupBps: input.markupBps, remoteStock: remote.stock, lastSyncedAt: new Date(), active: false
      })
    }
    catch (e) {
      await MarketProduct.updateOne({ _id: product._id }, { $set: { status: "PAUSED" } })
      throw e
    }
    return { productId: String(product._id), slug: product.slug, message: "Đã nhập vào gian hàng chính thức, đang tạm dừng đến khi Admin bật bán." }
  }),
updateListing: adminProcedure.input(z.object({ productId: id, active: z.boolean(), maxSourcePrice: z.number().int().min(1).max(1000000000).optional() })).mutation(async ({ input }) => {
    await connectDB()
    const mapping = await MarketSupplierMapping.findOne({ productId: input.productId })
    if (!mapping)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (input.active && process.env.MARKETPLACE_ENABLE_LIVE_API_PURCHASES !== "true")
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chưa bật MARKETPLACE_ENABLE_LIVE_API_PURCHASES trong server; không thể mở bán" })
    if (input.active) {
      const supplier = await MarketSupplier.findOne({ _id: mapping.supplierId, active: true })
      if (!supplier || mapping.remoteStock < 1 || (input.maxSourcePrice ?? mapping.maxSourcePrice) < mapping.sourcePrice)
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Nguồn API không hoạt động, hết hàng hoặc giá vốn vượt giới hạn" })
      await ensureOfficialMarketStore()
    }
    if (input.maxSourcePrice !== undefined)
      mapping.maxSourcePrice = input.maxSourcePrice
    mapping.active = input.active
    await mapping.save()
    await MarketProduct.updateOne({ _id: mapping.productId }, { $set: { status: input.active ? "ACTIVE" : "PAUSED" } })
    return { ok: true }
  }),
  sync: adminProcedure.input(z.object({ supplierId: id })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.admin.sync", String(ctx.user._id)), "sync supplier")
    await connectDB()
    return syncSupplierListings(input.supplierId)
  }),
  purchases: adminProcedure.query(async () => {
    await connectDB()
    const attempts = await MarketSupplierAttempt.find({}).sort({ createdAt: -1 }).limit(100).lean()
    return attempts.map(a => ({
      id: String(a._id), orderId: String(a.orderId), status: a.status,
      providerOrderId: a.providerOrderId || "", errorCode: a.errorCode || "", sentAt: a.sentAt
    }))
  }),
  finishConfirmed: adminProcedure.input(z.object({ orderId: id })).mutation(async ({ input }) => {
    await connectDB()
    return finalizeConfirmedPurchase(input.orderId) // Can only finish durable verified response; never resends provider request.
  }),
  reconcilePurchase: adminProcedure.input(z.discriminatedUnion("decision", [
    z.object({
      orderId: id, decision: z.literal("CONFIRMED"), proofReference: z.string().trim().min(6).max(160),
      note: z.string().trim().min(20).max(1000), lines: z.array(z.string().trim().min(1).max(3000)).min(1).max(50)
    }),
    z.object({
      orderId: id, decision: z.literal("NOT_PURCHASED"), proofReference: z.string().trim().min(6).max(160),
      note: z.string().trim().min(20).max(1000)
    }),
  ])).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.admin.reconcile", String(ctx.user._id)), "api manual reconcile")
    await connectDB()
    if (input.decision === "NOT_PURCHASED") {
      // Manual confirmation of NO purchase is final. Release the wallet hold,
      // close the order and record the provider evidence in one transaction.
      return withMarketTransaction(async (session) => {
        const o = await MarketOrder.findOne({
          _id: input.orderId, deliveryMode: "SUPPLIER_API",
          status: "RECONCILING", paymentStatus: "RESERVED"
        }).session(session)
        const attempt = await MarketSupplierAttempt.findOne({
          orderId: input.orderId,
          status: { $in: ["UNKNOWN", "SENDING"] }
        }).session(session)
        if (!o || !attempt)
          throw new TRPCError({ code: "CONFLICT", message: "Đơn API đã thay đổi trạng thái" })
        if (!/^[0-9a-f]{24}$/i.test(o.referenceId))
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Mã giữ tiền cần đối soát thủ công" })
        const path = `balanceReservations.${o.referenceId}`
        const changed = await User.updateOne({
          _id: o.buyerId, reservedMoney: { $gte: o.total },
          [`${path}.status`]: "reserved", [`${path}.amount`]: o.total
        }, { $inc: { reservedMoney: -o.total }, $set: { [`${path}.status`]: "released", [`${path}.updatedAt`]: new Date() } }, { session })
        if (changed.modifiedCount !== 1)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Trạng thái giữ tiền không khớp: cần đối soát" })
const orderUpdated = await MarketOrder.updateOne({ _id: o._id, status: "RECONCILING", paymentStatus: "RESERVED" }, { $set: { status: "CANCELLED", paymentStatus: "RELEASED" } }, { session })
        const attemptUpdated = await MarketSupplierAttempt.updateOne({ _id: attempt._id, status: { $in: ["UNKNOWN", "SENDING"] } }, {
          $set: {
            status: "REJECTED", errorCode: `ADMIN_VERIFIED_NO_PURCHASE:${input.proofReference}`,
            reconciledAt: new Date(), reconciledBy: ctx.user._id, reconciliationNote: input.note
          }
        }, { session })
        if (orderUpdated.modifiedCount !== 1 || attemptUpdated.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Đơn bị xử lý đồng thời, giao dịch chưa được thay đổi" })
        return { status: "CANCELLED" as const }
      })
    }
    const o = await MarketOrder.findOne({ _id: input.orderId, deliveryMode: "SUPPLIER_API", status: "RECONCILING", paymentStatus: "RESERVED" })
    if (!o || input.lines.length !== o.quantity)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Đơn không hợp lệ hoặc chưa đủ số lượng hàng đã đối soát" })
    // An Admin must supply independent transaction proof and exact delivered goods.
    // No second POST is sent to the supplier. Competing Admin decisions are CAS guarded.
    const encrypted = encryptDelivery(input.lines.map((x, i) => `${i + 1}. ${x}`).join("\n"))
    await withMarketTransaction(async (session) => {
      const order = await MarketOrder.findOne({ _id: o._id, status: "RECONCILING", paymentStatus: "RESERVED" }).session(session)
      if (!order)
        throw new TRPCError({ code: "CONFLICT", message: "Đơn API đã thay đổi trạng thái" })
      const changed = await MarketSupplierAttempt.updateOne({ orderId: o._id, status: { $in: ["UNKNOWN", "SENDING"] } }, {
        $set: {
          status: "CONFIRMED", encryptedResponse: encrypted, providerOrderId: input.proofReference,
          errorCode: "ADMIN_MANUALLY_VERIFIED", reconciledAt: new Date(),
          reconciledBy: ctx.user._id, reconciliationNote: input.note
        }
      }, { session })
      if (changed.modifiedCount !== 1)
        throw new TRPCError({ code: "CONFLICT", message: "Đơn API đã được Admin khác đối soát" })
    })
    return finalizeConfirmedPurchase(input.orderId)
  }),
})

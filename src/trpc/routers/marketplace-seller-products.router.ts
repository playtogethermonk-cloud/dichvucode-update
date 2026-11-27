import { escrowDeadline, DEFAULT_ESCROW_HOURS } from "@/features/marketplace/escrow-policy.mjs"
import { enforceV4CategoryPolicy } from "@/features/marketplace/v4-guards"
import { MarketOperationAudit } from "@/features/marketplace/v4-models"
import { hasPremiumSeller } from "@/features/marketplace/promotion-access"
import { planDeliveryBatch } from "@/features/marketplace/partial-delivery-policy.mjs"
import { withMarketTransaction } from "@/features/marketplace/finance"
import { recoverMarketDelivery } from "@/features/marketplace/recovery"
import { z } from "zod"
import { createHmac } from "node:crypto"
import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, protectedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { encryptValue, decryptValue } from "@/lib/encryption"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { assertMarketplaceSellerAction } from "@/features/marketplace/trust-safety"
import { MarketProduct, MarketStock, MarketStore, MarketOrder } from "@/features/marketplace/models"
import { requireStoreRole } from "@/features/marketplace/extension-guards"
import { MarketRestockWatch } from "@/features/marketplace/extension-models"
import { createForUser } from "@/services/notification.service"
import { readXlsxProductImport } from "@/lib/marketplace-xlsx.mjs"
import { consumeBalanceReservationAtomic, logBalanceChange } from "@/services/balance.service"
const id = z.string().regex(/^[a-f\d]{24}$/i)
const productInput = z.object({
  name: z.string().trim().min(5).max(160),
  description: z.string().trim().min(20).max(5000),
  category: z.string().trim().min(2).max(80),
  price: z.number().int().min(1000).max(100000000),
  deliveryMode: z.enum(["INSTANT_STOCK", "MANUAL"]),
  manualHours: z.number().int().min(1).max(168).default(24),
  warrantyHours: z.number().int().min(0).max(2160).default(24),
  serviceDurationDays: z.number().int().min(1).max(3660).optional(),
imageUrl: z.string().trim().max(1024).refine(x => !x || /^\/uploads\/marketplace-store\/[\w.-]+$/i.test(x) || /^https:\/\/[^\s@]+$/i.test(x),
    "Ảnh phải là URL HTTPS hoặc ảnh từ VNHost").default(""),
  variationGroup: z.string().trim().max(80).default(""),
  variationLabel: z.string().trim().max(100).default(""),
}).strict()
async function requireActiveStore(userId: Types.ObjectId | string, role: "PRODUCTS" | "ORDERS" = "PRODUCTS") {
  const { store } = await requireStoreRole(String(userId), role)
  if (!store || store.status !== "ACTIVE")
    throw new TRPCError({ code: "FORBIDDEN", message: "Bạn phải có gian hàng đang hoạt động" })
  return store
}
export const marketplaceSellerProductsRouter = createTRPCRouter({
  myStore: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const store = await requireStoreRole(String(ctx.user._id), "PRODUCTS").then(x => x.store).catch(() => null)
    return store ? {
      id: String(store._id), slug: store.slug, name: store.name, status: store.status, description: store.description,
      acceptingOrders: store.acceptingOrders !== false
    } : null
  }),
  myProducts: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const store = await requireStoreRole(String(ctx.user._id), "PRODUCTS").then(x => x.store).catch(() => null)
    if (!store)
      return []
    const products = await MarketProduct.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(200).lean()
    const counts = await MarketStock.aggregate<{
      _id: any
      count: number
    }>([
      { $match: { productId: { $in: products.map(p => p._id) }, status: "AVAILABLE" } },
      { $group: { _id: "$productId", count: { $sum: 1 } } },
    ])
    const countMap = new Map(counts.map(x => [String(x._id), x.count]))
    return products.map(p => ({
      id: String(p._id), slug: p.slug, name: p.name, price: p.price,
      category: p.category, description: p.description, deliveryMode: p.deliveryMode, status: p.status,
      available: countMap.get(String(p._id)) || 0, warrantyHours: p.warrantyHours ?? 48, serviceDurationDays: p.serviceDurationDays ?? null,
      imageUrl: p.imageUrl || "", variationGroup: p.variationGroup || "", variationLabel: p.variationLabel || "",
      salePrice: p.salePrice || null, saleStartsAt: p.saleStartsAt || null, saleEndsAt: p.saleEndsAt || null, createdAt: p.createdAt
    }))
  }),
  searchActiveProducts: protectedProcedure.input(z.object({
    search: z.string().trim().max(80).default(""),
    deliveryMode: z.enum(["ALL", "INSTANT_STOCK", "MANUAL"]).default("ALL")
  }).strict()).query(async ({ ctx, input }) => {
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    const filter: Record<string, unknown> = { storeId: store._id, status: "ACTIVE" }
    if (input.deliveryMode !== "ALL")
      filter.deliveryMode = input.deliveryMode
    if (input.search)
      filter.name = { $regex: input.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" }
    const products = await MarketProduct.find(filter).select("_id name price deliveryMode status")
      .sort({ createdAt: -1 }).limit(60).lean()
    return products.map(p => ({ id: String(p._id), name: p.name, price: p.price, deliveryMode: p.deliveryMode, status: p.status }))
  }),
  // Searchable/paginated management for large Seller catalogs (including Premium).
  myProductsPage: protectedProcedure.input(z.object({
    page: z.number().int().min(1).max(250).default(1),
    search: z.string().trim().max(80).default("")
  }).strict()).query(async ({ ctx, input }) => {
    await connectDB()
    const store = await requireStoreRole(String(ctx.user._id), "PRODUCTS").then(x => x.store).catch(() => null)
    if (!store)
      return { items: [], total: 0, page: input.page, pageSize: 40 }
    const escaped = input.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const filter: Record<string, unknown> = { storeId: store._id }
    if (escaped)
      filter.name = { $regex: escaped, $options: "i" }
    const total = await MarketProduct.countDocuments(filter)
    const products = await MarketProduct.find(filter).sort({ createdAt: -1, _id: -1 })
      .skip((input.page - 1) * 40).limit(40).lean()
    const counts = await MarketStock.aggregate<{
      _id: any
      count: number
    }>([
      { $match: { productId: { $in: products.map(p => p._id) }, status: "AVAILABLE" } },
      { $group: { _id: "$productId", count: { $sum: 1 } } },
    ])
    const countMap = new Map(counts.map(c => [String(c._id), c.count]))
    return {
      total, page: input.page, pageSize: 40, items: products.map(p => ({
        id: String(p._id), slug: p.slug, name: p.name, price: p.price, category: p.category,
        description: p.description, deliveryMode: p.deliveryMode, status: p.status,
        available: countMap.get(String(p._id)) || 0, warrantyHours: p.warrantyHours ?? 48, serviceDurationDays: p.serviceDurationDays ?? null,
        imageUrl: p.imageUrl || "", variationGroup: p.variationGroup || "", variationLabel: p.variationLabel || "",
      }))
    }
  }),
  myStockPage: protectedProcedure.input(z.object({
    page: z.number().int().min(1).max(100000).default(1), productId: id.optional(),
    status: z.enum(["ALL", "AVAILABLE", "RESERVED", "DELIVERED", "DISABLED"]).default("ALL")
  }).strict()).query(async ({ ctx, input }) => {
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    const filter: Record<string, unknown> = { storeId: store._id }
    if (input.productId) {
      const owns = await MarketProduct.exists({ _id: input.productId, storeId: store._id })
      if (!owns)
        throw new TRPCError({ code: "FORBIDDEN" })
      filter.productId = new Types.ObjectId(input.productId)
    }
    if (input.status !== "ALL")
      filter.status = input.status
    const [total, rows] = await Promise.all([MarketStock.countDocuments(filter),
MarketStock.find(filter).select("_id productId status batchId batchQuarantined disabledReason reservationId orderId createdAt").sort({ _id: -1 }).skip((input.page - 1) * 30).limit(30).lean()])
    return {
      total, page: input.page, pageSize: 30, items: rows.map(r => ({
        id: String(r._id), productId: String(r.productId),
        status: r.status, batchId: r.batchId ? String(r.batchId) : null, quarantined: !!r.batchQuarantined,
        disabledReason: r.disabledReason || "", reserved: !!r.reservationId, orderAssigned: !!r.orderId
      }))
    }
  }),
  revealAvailableStock: protectedProcedure.input(z.object({ stockId: id }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.reveal", String(ctx.user._id)), "stock reveal")
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ chủ shop được xem nội dung mã hàng" })
    const stock = await MarketStock.findOne({
      _id: input.stockId, storeId: store._id, status: "AVAILABLE",
      batchQuarantined: { $ne: true }, orderId: { $exists: false }, reservationId: { $exists: false }
    }).select("+encryptedContent productId").lean()
    if (!stock)
      throw new TRPCError({ code: "CONFLICT", message: "Mã hàng không còn khả dụng hoặc đang được giữ" })
    const product = await MarketProduct.exists({ _id: stock.productId, storeId: store._id, status: "ACTIVE" })
    if (!product)
      throw new TRPCError({ code: "CONFLICT", message: "Sản phẩm không còn bán" })
    const plaintext = decryptValue(stock.encryptedContent)
    if (plaintext === null)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không giải mã được mã hàng" })
    await MarketOperationAudit.create({
      storeId: store._id, actorId: ctx.user._id, entityType: "STOCK", entityId: stock._id,
      action: "REVEAL_AVAILABLE_STOCK", after: { productId: String(stock.productId) }
    })
    return { content: plaintext }
  }),
  softDeleteProduct: protectedProcedure.input(z.object({ productId: id }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.delete", String(ctx.user._id)), "soft-delete product")
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ chủ shop được xóa sản phẩm" })
    return withMarketTransaction(async (session) => {
      const product = await MarketProduct.findOne({ _id: input.productId, storeId: store._id, status: { $in: ["ACTIVE", "PAUSED"] } }).session(session)
      if (!product)
        throw new TRPCError({ code: "CONFLICT", message: "Sản phẩm đã bị xóa hoặc không thuộc shop" })
      const pending = await MarketOrder.exists({
        productId: product._id, storeId: store._id, status: {
          $in: ["PENDING_PAYMENT",
            "AWAITING_SELLER", "PROCESSING", "RECONCILING", "CANCELLING", "DELIVERED", "DISPUTED"]
        }
      }).session(session)
      if (pending)
        throw new TRPCError({ code: "CONFLICT", message: "Sản phẩm còn đơn hàng cần hoàn tất. Hãy xử lý xong trước khi xóa." })
      const held = await MarketStock.exists({ productId: product._id, storeId: store._id, status: "RESERVED" }).session(session)
      if (held)
        throw new TRPCError({ code: "CONFLICT", message: "Còn tài nguyên đang được giữ cho khách" })
const changed = await MarketProduct.updateOne({ _id: product._id, storeId: store._id, status: { $in: ["ACTIVE", "PAUSED"] } },
        { $set: { status: "DELETED", deletedAt: new Date() } }, { session })
      if (changed.modifiedCount !== 1)
        throw new TRPCError({ code: "CONFLICT" })
      const stock = await MarketStock.updateMany({
        productId: product._id, storeId: store._id, status: "AVAILABLE",
        orderId: { $exists: false }, reservationId: { $exists: false }
      }, { $set: { status: "DISABLED", disabledReason: "PRODUCT_DELETED" } }, { session })
      await MarketOperationAudit.create([{
        storeId: store._id, actorId: ctx.user._id, entityType: "PRODUCT", entityId: product._id,
        action: "SOFT_DELETE", after: { stockDisabled: stock.modifiedCount }
      }], { session })
      return { ok: true, stockDisabled: stock.modifiedCount }
    })
  }),
  transferUnsoldStock: protectedProcedure.input(z.object({ stockId: id, targetProductId: id }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.transfer", String(ctx.user._id)), "transfer unused stock")
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id), "PRODUCTS")
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    return withMarketTransaction(async (session) => {
      const target = await MarketProduct.findOne({
        _id: input.targetProductId, storeId: store._id, status: "ACTIVE",
        deliveryMode: "INSTANT_STOCK"
      }).session(session)
      if (!target)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Sản phẩm nhận không khả dụng" })
      const old = await MarketStock.findOne({
        _id: input.stockId, storeId: store._id, status: "DISABLED",
        disabledReason: "PRODUCT_DELETED", batchQuarantined: { $ne: true }, orderId: { $exists: false }, reservationId: { $exists: false },
        deliveredAt: { $exists: false }
      }).session(session)
      if (!old)
        throw new TRPCError({ code: "CONFLICT", message: "Mã đã giao/giữ hoặc không đủ điều kiện chuyển" })
      const source = await MarketProduct.findOne({ _id: old.productId, storeId: store._id, status: "DELETED" }).session(session)
      if (!source)
        throw new TRPCError({ code: "CONFLICT", message: "Mã không thuộc sản phẩm đã xóa" })
      const moved = await MarketStock.updateOne({
        _id: old._id, productId: source._id, status: "DISABLED",
        disabledReason: "PRODUCT_DELETED", orderId: { $exists: false }, reservationId: { $exists: false }
      }, {
        $set: {
          productId: target._id,
          status: "AVAILABLE", disabledReason: ""
        }
      }, { session })
      if (moved.modifiedCount !== 1)
        throw new TRPCError({ code: "CONFLICT" })
      await MarketOperationAudit.create([{
        storeId: store._id, actorId: ctx.user._id, entityType: "STOCK", entityId: old._id,
        action: "TRANSFER_UNUSED_STOCK", before: { productId: String(source._id) }, after: { productId: String(target._id) }
      }], { session })
      return { ok: true }
    })
  }),
  previewExcel: protectedProcedure.input(z.object({ base64: z.string().min(50).max(710000) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.excel", String(ctx.user._id)), "excel preview")
    await connectDB()
    await requireActiveStore(ctx.user._id)
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Dữ liệu Excel không hợp lệ" })
    const buffer = Buffer.from(input.base64, "base64")
    if (buffer.length > 524288)
      throw new TRPCError({ code: "BAD_REQUEST", message: "File Excel tối đa 512 KB" })
    try {
      return { products: readXlsxProductImport(buffer) }
    }
    catch (error) {
      throw new TRPCError({ code: "BAD_REQUEST", message: (error as Error).message })
    }
  }),
  createProduct: protectedProcedure.input(productInput).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.product", String(ctx.user._id)), "create product")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id)
    await enforceV4CategoryPolicy(input.category, "PRODUCT", 1, input.warrantyHours, input.manualHours)
    await assertMarketplaceSellerAction(store._id, "LIST")
    // Basic automatic publication gate. Human moderation occurs only for reported/flagged items.
    const disallowed = /\b(?:stolen|stealer|ransomware|phishing kit|đánh cắp tài khoản)\b/i
    if (disallowed.test(`${input.name} ${input.description}`))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Nội dung thuộc nhóm bị cấm đăng bán" })
    const productLimit = await hasPremiumSeller(store._id) ? 5000 : 2000
    if (await MarketProduct.countDocuments({ storeId: store._id }) >= productLimit)
      throw new TRPCError({ code: "FORBIDDEN", message: `Gian hàng đã đạt giới hạn ${productLimit} sản phẩm` })
    const slugBase = input.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 75) || "san-pham"
    const unique = String(new (await import("mongoose")).Types.ObjectId()).slice(-8)
    const product = await MarketProduct.create({
      ...input, storeId: store._id, ownerId: store.ownerId, ownerType: "SELLER",
      slug: `${slugBase}-${unique}`, status: "ACTIVE"
    })
    return { id: String(product._id), slug: product.slug }
  }),
updateProduct: protectedProcedure.input(productInput.pick({ name: true, category: true, description: true, price: true, imageUrl: true, manualHours: true, warrantyHours: true, serviceDurationDays: true, variationGroup: true, variationLabel: true }).extend({ productId: id, serviceDurationDays: z.number().int().min(1).max(3660).nullable().optional() })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.edit", String(ctx.user._id)), "edit product")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id)
    await enforceV4CategoryPolicy(input.category, "PRODUCT", 1, input.warrantyHours, input.manualHours)
    await assertMarketplaceSellerAction(store._id, "LIST")
    const forbidden = /\b(?:stolen|stealer|ransomware|phishing kit|đánh cắp tài khoản)\b/i
    if (forbidden.test(`${input.name} ${input.description}`))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Nội dung thuộc nhóm bị cấm" })
    const modified = await MarketProduct.findOneAndUpdate({
      _id: input.productId, storeId: store._id,
      deliveryMode: { $in: ["INSTANT_STOCK", "MANUAL"] }, status: { $nin: ["RESTRICTED", "DELETED"] }
    }, {
      $set: {
        name: input.name, category: input.category, description: input.description,
        price: input.price, imageUrl: input.imageUrl, manualHours: input.manualHours, warrantyHours: input.warrantyHours,
        ...(input.serviceDurationDays ? { serviceDurationDays: input.serviceDurationDays } : {}),
        variationGroup: input.variationGroup, variationLabel: input.variationLabel
      },
      ...(input.serviceDurationDays === null ? { $unset: { serviceDurationDays: 1 } } : {}),
    }, { new: true, runValidators: true })
    if (!modified)
      throw new TRPCError({ code: "FORBIDDEN", message: "Sản phẩm không thuộc quyền quản lý hoặc đã bị hạn chế" })
    void MarketOperationAudit.create({
      storeId: store._id, actorId: ctx.user._id, entityType: "PRODUCT", entityId: modified._id,
      action: "EDIT_PRODUCT", after: { price: input.price, name: input.name, category: input.category }
    }).catch(() => { })
    return { ok: true }
  }),
  setProductStatus: protectedProcedure.input(z.object({ productId: id, status: z.enum(["ACTIVE", "PAUSED"]) })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const store = await requireActiveStore(ctx.user._id)
    if (input.status === "ACTIVE") await assertMarketplaceSellerAction(store._id, "LIST")
    const changed = await MarketProduct.findOneAndUpdate({
      _id: input.productId, storeId: store._id,
      status: { $nin: ["RESTRICTED", "DELETED"] }
    }, { $set: { status: input.status } }, { new: true })
    if (!changed)
      throw new TRPCError({ code: "FORBIDDEN", message: "Sản phẩm không tồn tại hoặc đã bị hạn chế" })
    return { ok: true }
  }),
addStock: protectedProcedure.input(z.object({ productId: id, lines: z.array(z.string().trim().min(1).max(3000)).min(1).max(100) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.stock", String(ctx.user._id)), "add stock")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id)
const product = await MarketProduct.findOne({ _id: input.productId, storeId: store._id, deliveryMode: "INSTANT_STOCK", status: { $nin: ["RESTRICTED", "DELETED"] } })
    if (!product)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Sản phẩm không cho phép nhập kho" })
    const secret = process.env.MARKETPLACE_STOCK_HASH_SECRET || process.env.ENCRYPTION_KEY
    if (!secret)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thiếu cấu hình khóa bảo vệ kho hàng" })
    const uniqueLines = [...new Set(input.lines)]
    const ops = uniqueLines.map(line => {
      const contentHash = createHmac("sha256", secret).update(line).digest("hex")
      return {
        updateOne: {
          filter: { storeId: store._id, contentHash }, update: {
            $setOnInsert: {
              productId: product._id, storeId: store._id, contentHash, encryptedContent: encryptValue(line)!, status: "AVAILABLE" as const,
            }
          }, upsert: true
        }
      }
    })
    const result = await MarketStock.bulkWrite(ops)
    if (result.upsertedCount > 0) {
      const watchers = await MarketRestockWatch.find({ productId: product._id, notifiedAt: null }).limit(100).lean()
      await MarketRestockWatch.updateMany({ _id: { $in: watchers.map(w => w._id) } }, { $set: { notifiedAt: new Date() } })
      for (const watcher of watchers)
        void createForUser(watcher.userId, {
          type: "system",
          title: "Sản phẩm đã có hàng trở lại", content: product.name,
          link: `/marketplace/product/${product.slug}`
        })
    }
    return { ok: true, added: result.upsertedCount }
  }),
  bulkCreate: protectedProcedure.input(z.object({ products: z.array(productInput).min(1).max(30) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.bulkCreate", String(ctx.user._id)), "bulk create products")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id)
    const productLimit = await hasPremiumSeller(store._id) ? 5000 : 2000
    if (await MarketProduct.countDocuments({ storeId: store._id }) + input.products.length > productLimit)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Vượt giới hạn ${productLimit} sản phẩm của gian hàng` })
    const forbidden = /\b(?:stolen|stealer|ransomware|phishing kit|đánh cắp tài khoản)\b/i
    if (input.products.some(p => forbidden.test(p.name + " " + p.description)))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Có sản phẩm thuộc nhóm bị cấm" })
    const records = input.products.map(p => {
const slugBase = p.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 75) || "san-pham"
return { ...p, slug: `${slugBase}-${new Types.ObjectId().toString().slice(-8)}`, ownerId: store.ownerId, ownerType: "SELLER", storeId: store._id, status: "ACTIVE" }
    })
    const { withMarketTransaction } = await import("@/features/marketplace/finance")
    await withMarketTransaction(async (session) => { await MarketProduct.insertMany(records, { session }) })
    return { created: records.length }
  }),
  scheduleSale: protectedProcedure.input(z.object({
    productId: id, salePrice: z.number().int().min(1000).max(100000000).nullable(),
    startsAt: z.coerce.date().optional(), endsAt: z.coerce.date().optional()
  })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.sale", String(ctx.user._id)), "schedule sale")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id)
const product = await MarketProduct.findOne({ _id: input.productId, storeId: store._id, status: { $nin: ["RESTRICTED", "DELETED"] }, deliveryMode: { $in: ["INSTANT_STOCK", "MANUAL"] } })
    if (!product)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (input.salePrice === null) {
      await MarketProduct.updateOne({ _id: product._id }, { $unset: { salePrice: 1, saleStartsAt: 1, saleEndsAt: 1 } })
    }
    else {
      if (input.salePrice >= product.price || !input.startsAt || !input.endsAt || input.startsAt >= input.endsAt ||
        input.endsAt.getTime() <= Date.now())
        throw new TRPCError({ code: "BAD_REQUEST", message: "Giá giảm phải nhỏ hơn giá gốc và thời gian kết thúc phải trong tương lai" })
      await MarketProduct.updateOne({ _id: product._id }, { $set: { salePrice: input.salePrice, saleStartsAt: input.startsAt, saleEndsAt: input.endsAt } })
    }
    return { ok: true }
  }),
  duplicateProduct: protectedProcedure.input(z.object({ productId: id })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.duplicate", String(ctx.user._id)), "duplicate product")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id)
const original = await MarketProduct.findOne({ _id: input.productId, storeId: store._id, status: { $nin: ["RESTRICTED", "DELETED"] }, deliveryMode: { $in: ["INSTANT_STOCK", "MANUAL"] } }).lean()
    if (!original)
      throw new TRPCError({ code: "NOT_FOUND" })
    const slug = `${original.slug.slice(0, 70)}-copy-${new Types.ObjectId().toString().slice(-8)}`
    const p = await MarketProduct.create({
      storeId: store._id, ownerId: store.ownerId,
      ownerType: "SELLER", slug, name: `${original.name} - bản sao`.slice(0, 160),
      description: original.description, category: original.category, price: original.price,
      deliveryMode: original.deliveryMode, manualHours: original.manualHours,
      warrantyHours: original.warrantyHours ?? 48, variationGroup: original.variationGroup || "",
      variationLabel: original.variationLabel || "", status: "PAUSED"
    })
    return { id: String(p._id), slug: p.slug }
  }),
bulkStatus: protectedProcedure.input(z.object({ productIds: z.array(id).min(1).max(100), status: z.enum(["ACTIVE", "PAUSED"]) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.bulk", String(ctx.user._id)), "bulk product update")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id)
const result = await MarketProduct.updateMany({ _id: { $in: input.productIds }, storeId: store._id, status: { $nin: ["RESTRICTED", "DELETED"] } }, { $set: { status: input.status } })
    return { updated: result.modifiedCount }
  }),
  myOrders: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const store = await requireStoreRole(String(ctx.user._id), "ORDERS").then(x => x.store).catch(() => null)
    if (!store)
      return []
    const orders = await MarketOrder.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(200).lean()
    return orders.map(o => ({
      id: String(o._id), productName: o.productName, quantity: o.quantity,
      total: o.total, deliveredQuantity: o.deliveredQuantity || 0, status: o.status, paymentStatus: o.paymentStatus, deliveryMode: o.deliveryMode,
      deadlineAt: o.deadlineAt, reviewDeadlineAt: o.reviewDeadlineAt ?? null, receiptAcknowledgedAt: o.receiptAcknowledgedAt ?? null, createdAt: o.createdAt
    }))
  }),
  /** Seller hands over some units; escrow stays fully RESERVED until all units arrive.
   * Unique inventory HMAC and the order counter commit together.
   */
  deliverPart: protectedProcedure.input(z.object({
    orderId: id,
    lines: z.array(z.string().trim().min(1).max(3000)).min(1).max(20)
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.delivery.part", String(ctx.user._id)), "partial delivery")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id, "ORDERS")
    if (new Set(input.lines).size !== input.lines.length)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Tài nguyên trong lượt giao bị trùng" })
    const secret = process.env.MARKETPLACE_STOCK_HASH_SECRET || process.env.ENCRYPTION_KEY
    if (!secret)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thiếu khóa mã hóa kho" })
    let result: {
      delivered: number
      remaining: number
      complete: boolean
    }
    try {
      result = await withMarketTransaction(async (session) => {
        const order = await MarketOrder.findOne({
          _id: input.orderId, storeId: store._id, deliveryMode: "MANUAL",
          status: "AWAITING_SELLER", paymentStatus: "RESERVED", deadlineAt: { $gt: new Date() }
        }).session(session)
        if (!order)
          throw new TRPCError({ code: "CONFLICT", message: "Đơn không còn chờ giao; nếu đã quá hạn cần Admin đối soát" })
        let plan: ReturnType<typeof planDeliveryBatch>
        try {
          plan = planDeliveryBatch(order.quantity, order.deliveredQuantity || 0, input.lines.length)
        }
        catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Số lượng giao vượt số lượng chưa giao" })
        }
        const existing = await MarketStock.countDocuments({ orderId: order._id, status: "RESERVED" }).session(session)
        if (existing !== (order.deliveredQuantity || 0))
          throw new TRPCError({ code: "CONFLICT", message: "Dữ liệu giao từng phần không khớp; cần đối soát" })
        await MarketStock.insertMany(input.lines.map(line => ({
          productId: order.productId, storeId: store._id,
          contentHash: createHmac("sha256", secret).update(line).digest("hex"), encryptedContent: encryptValue(line),
          orderId: order._id, status: "RESERVED"
        })), { session })
        const updated = await MarketOrder.updateOne({
          _id: order._id, status: "AWAITING_SELLER", paymentStatus: "RESERVED",
          deliveredQuantity: (order.deliveredQuantity || 0) === 0 ? { $in: [0, null] } : order.deliveredQuantity
        }, { $set: { deliveredQuantity: plan.delivered, status: plan.complete ? "PROCESSING" : "AWAITING_SELLER" } }, { session })
        if (updated.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Có lượt giao khác vừa được ghi nhận" })
        return plan
      })
    }
    catch (error) {
      if ((error as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Tài nguyên đã có trong kho hoặc đã giao tại gian hàng" })
      throw error
    }
    if (result.complete) {
      const recovered = await recoverMarketDelivery(input.orderId)
      if (recovered.status !== "DELIVERED")
        return { ...result, status: "RECONCILE_REQUIRED" as const }
    }
    void createForUser((await MarketOrder.findById(input.orderId).select("buyerId").lean())!.buyerId, {
      type: "order", title: result.complete ? "Đã giao đủ tài nguyên MMO" : "Seller đã giao một phần đơn MMO",
      content: `${result.delivered} / ${result.delivered + result.remaining} tài nguyên`, link: `/customer/orders/${input.orderId}`
    })
    return { ...result, status: result.complete ? "DELIVERED" as const : "PARTIAL" as const }
  }),
deliverManual: protectedProcedure.input(z.object({ orderId: id, lines: z.array(z.string().trim().min(1).max(3000)).min(1).max(50) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.deliver", String(ctx.user._id)), "deliver order")
    await connectDB()
    const store = await requireActiveStore(ctx.user._id, "ORDERS")
    const order = await MarketOrder.findOne({
      _id: input.orderId, storeId: store._id,
      deliveryMode: "MANUAL", status: "AWAITING_SELLER", paymentStatus: "RESERVED", deliveredQuantity: { $in: [0, null] }, deadlineAt: { $gt: new Date() }
    })
    if (!order)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn không còn ở trạng thái chờ giao" })
    if (order.quantity !== input.lines.length)
      throw new TRPCError({ code: "BAD_REQUEST", message: `Cần giao đủ ${order.quantity} tài nguyên` })
    if (new Set(input.lines).size !== input.lines.length)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể giao cùng một tài nguyên nhiều lần" })
    const secret = process.env.MARKETPLACE_STOCK_HASH_SECRET || process.env.ENCRYPTION_KEY
    if (!secret)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chưa cấu hình khóa bảo vệ tài nguyên" })
const lock = await MarketOrder.findOneAndUpdate({ _id: order._id, status: "AWAITING_SELLER", paymentStatus: "RESERVED", deliveredQuantity: { $in: [0, null] } }, { $set: { status: "PROCESSING" } }, { new: true })
    if (!lock)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn đang được xử lý" })
    // Encrypt before charging. No seller-supplied plaintext is returned via list APIs.
    let encrypted: string | null = null
    try {
      encrypted = encryptValue(input.lines.map((line, i) => `${i + 1}. ${line}`).join("\n"))
    }
    catch {
      await MarketOrder.updateOne({ _id: order._id, status: "PROCESSING", paymentStatus: "RESERVED" }, { $set: { status: "AWAITING_SELLER" } })
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể mã hóa hàng giao" })
    }
    // Store encrypted evidence BEFORE charging: a worker can recover after server crash.
    // Unique HMAC across a shop disallows re-selling a key/account already in instant stock or a past manual delivery.
    const inserted: Types.ObjectId[] = []
    try {
      for (const line of input.lines) {
        const contentHash = createHmac("sha256", secret).update(line).digest("hex")
        const row = await MarketStock.create({
          productId: order.productId, storeId: store._id,
          contentHash, encryptedContent: encryptValue(line), status: "RESERVED", orderId: order._id
        })
        inserted.push(new Types.ObjectId(String(row._id)))
      }
      await MarketOrder.updateOne({ _id: order._id, status: "PROCESSING", paymentStatus: "RESERVED" }, { $set: { encryptedDelivery: encrypted } })
    }
    catch (e) {
      await MarketStock.deleteMany({ _id: { $in: inserted }, status: "RESERVED", orderId: order._id })
      await MarketOrder.updateOne({ _id: order._id, status: "PROCESSING", paymentStatus: "RESERVED" }, { $set: { status: "AWAITING_SELLER" } })
      if ((e as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Tài nguyên đã được nhập hoặc giao trước đó tại gian hàng" })
      throw e
    }
    const charge = await consumeBalanceReservationAtomic(order.buyerId, order.total, order.referenceId)
    if (!charge) {
      await MarketOrder.updateOne({ _id: order._id, status: "PROCESSING" }, { $set: { status: "RECONCILING" } })
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thanh toán cần đối soát. Không gửi hàng lần nữa." })
    }
    logBalanceChange({
      userId: order.buyerId, moneyBefore: charge.moneyBefore, moneyAfter: charge.moneyAfter,
      moneyChange: -order.total, content: `Mua MMO #${String(order._id)}`, module: "marketplace", orderId: String(order._id)
    })
    // If DB write fails, the order remains PROCESSING for reconciliation; no automatic refund.
    const deliveredAt = new Date()
    await MarketOrder.updateOne({ _id: order._id, status: "PROCESSING" }, {
      $set: {
        encryptedDelivery: encrypted,
        status: "DELIVERED", paymentStatus: "CHARGED", deliveredAt: deliveredAt, reviewDeadlineAt: escrowDeadline(deliveredAt, order.escrowHours ?? DEFAULT_ESCROW_HOURS)
      }
    })
    await MarketStock.updateMany({ orderId: order._id, status: "RESERVED" }, { $set: { status: "DELIVERED", deliveredAt } })
    void createForUser(order.buyerId, {
      type: "order", title: "Seller đã giao hàng MMO",
      content: `Đơn ${String(order._id)} đã có tài nguyên giao.`, link: `/customer/orders/${String(order._id)}`
    })
    return { ok: true }
  }),
})

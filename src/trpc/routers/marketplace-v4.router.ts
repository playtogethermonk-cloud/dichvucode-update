/** Marketplace 4.0 — Buyer/Seller/Admin operations; no new payment rail or supplier API. */
import { createHmac } from "node:crypto"
import { z } from "zod"
import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, protectedProcedure, adminProcedure, loggedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { encryptValue } from "@/lib/encryption"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { withMarketTransaction } from "@/features/marketplace/finance"
import { requireExtraEnabled, requireStoreRole, getExtraFlags } from "@/features/marketplace/extension-guards"
import { enforceV4CategoryPolicy } from "@/features/marketplace/v4-guards"
import { getMarketplaceFlags, canBuyFromStore } from "@/features/marketplace/visibility"
import { MarketProduct, MarketStock, MarketStore, MarketOrder } from "@/features/marketplace/models"
import { User } from "@/models/user.model"
import { createForUser } from "@/services/notification.service"
import { validateWholesaleTiers, nextRecurringDate } from "@/features/marketplace/v4-policy.mjs"
import { MarketWholesale, MarketNegotiation, MarketStockReservation, MarketRecurringPlan, MarketRecurringRun, MarketMilestoneContract,
  MarketStockBatch, MarketPricingRule, MarketCategoryPolicy, MarketOperationAudit, MarketAutomationNotice, MarketProductCost,
  MarketQualityAlert, } from "@/features/marketplace/v4-models"
const oid = z.string().regex(/^[0-9a-f]{24}$/i)
const price = z.number().int().min(1000).max(100000000)
const quant = z.number().int().min(1).max(500)
const note = z.string().trim().max(500)
const str = (value: unknown) => String(value)
async function limit(actorId: Types.ObjectId, kind: string) {
  await consumeRateLimit(mutationLimiter, composeKey(`market.v4.${kind}`, str(actorId)), kind)
}
async function sellerStore(actor: Types.ObjectId | string) {
  const { store, isOwner } = await requireStoreRole(str(actor), "PRODUCTS")
  if (store.status !== "ACTIVE")
    throw new TRPCError({ code: "FORBIDDEN", message: "Gian hàng chưa hoạt động" })
  return { store, isOwner }
}
async function ownedProduct(actor: Types.ObjectId | string, productId: string) {
  const { store, isOwner } = await sellerStore(actor)
const product = await MarketProduct.findOne({ _id: productId, storeId: store._id, deliveryMode: { $in: ["MANUAL", "INSTANT_STOCK"] }, status: { $ne: "RESTRICTED" } })
  if (!product)
    throw new TRPCError({ code: "FORBIDDEN", message: "Sản phẩm không thuộc gian hàng" })
  return { product, store, isOwner }
}
export const marketplaceV4Router = createTRPCRouter({
  wholesaleForProduct: loggedProcedure.input(z.object({ productId: oid })).query(async ({ input }) => {
    await connectDB()
    if (!(await getExtraFlags()).wholesale)
      return []
    const product = await MarketProduct.findById(input.productId).lean()
    if (!product || product.status !== "ACTIVE" || product.deliveryMode === "SUPPLIER_API")
      return []
    const store = await MarketStore.findOne({ _id: product.storeId, ownerType: "SELLER", status: "ACTIVE" }).lean()
    if (!store)
      return []
    const rule = await MarketWholesale.findOne({ productId: product._id, active: true }).lean()
    return rule?.tiers || []
  }),
  sellerWholesale: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await sellerStore(ctx.user._id)
    const rules = await MarketWholesale.find({ storeId: store._id }).lean()
    return rules.map(x => ({ id: str(x._id), productId: str(x.productId), tiers: x.tiers, active: x.active }))
  }),
  setWholesale: protectedProcedure.input(z.object({
    productId: oid, active: z.boolean(),
    tiers: z.array(z.object({ minQuantity: z.number().int().min(2).max(500), unitPrice: price })).max(10)
  })).mutation(async ({ ctx, input }) => {
    await limit(ctx.user._id, "wholesale")
    await connectDB()
    await requireExtraEnabled("wholesale")
    const { product, store } = await ownedProduct(ctx.user._id, input.productId)
    await enforceV4CategoryPolicy(product.category, "WHOLESALE", 1, product.warrantyHours, product.manualHours)
    if (!validateWholesaleTiers(input.tiers, product.price))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Bậc giá phải tăng số lượng và giảm đơn giá, không dưới 1.000đ" })
await MarketWholesale.updateOne({ productId: product._id }, { $set: { storeId: store._id, tiers: input.tiers, active: input.active } }, { upsert: true, runValidators: true })
await MarketOperationAudit.create({ storeId: store._id, actorId: ctx.user._id, entityType: "WHOLESALE", entityId: product._id, action: "SET_TIERS", after: input })
    return { ok: true }
  }),
proposePrice: protectedProcedure.input(z.object({ productId: oid, quantity: quant, unitPrice: price, message: note.default("") })).mutation(async ({ ctx, input }) => {
    await limit(ctx.user._id, "negotiate")
    await connectDB()
    await requireExtraEnabled("negotiations")
    const product = await MarketProduct.findOne({ _id: input.productId, status: "ACTIVE", deliveryMode: { $in: ["INSTANT_STOCK", "MANUAL"] } })
    if (!product || input.unitPrice > product.price || input.unitPrice < Math.max(1000, Math.ceil(product.price * .5)))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Giá đề xuất phải nằm trong giới hạn 50–100% giá niêm yết" })
    const store = await MarketStore.findOne({ _id: product.storeId, ownerType: "SELLER", status: "ACTIVE", acceptingOrders: { $ne: false } })
    if (!store || str(store.ownerId) === str(ctx.user._id))
      throw new TRPCError({ code: "FORBIDDEN" })
    if (!(await User.exists({ _id: ctx.user._id, banned: { $ne: 1 } })))
      throw new TRPCError({ code: "FORBIDDEN" })
    await enforceV4CategoryPolicy(product.category, "NEGOTIATE", input.quantity, product.warrantyHours, product.manualHours)
    if (await MarketNegotiation.countDocuments({ buyerId: ctx.user._id, productId: product._id, status: { $in: ["PENDING", "COUNTERED", "ACCEPTED"] } }) >= 3)
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Bạn đang có ba đề xuất mở cho sản phẩm này" })
    const offer = await MarketNegotiation.create({
      buyerId: ctx.user._id, sellerId: store.ownerId, storeId: store._id,
      productId: product._id, quantity: input.quantity, unitPrice: input.unitPrice, message: input.message,
      lastActorId: ctx.user._id, expiresAt: new Date(Date.now() + 72 * 3600000), status: "PENDING", rounds: 0
    })
    void createForUser(store.ownerId!, { type: "system", title: "Có đề xuất giá mới", content: product.name, link: "/seller/negotiations" }).catch(() => { })
    return { id: str(offer._id) }
  }),
  myNegotiations: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const offers = await MarketNegotiation.find({ buyerId: ctx.user._id }).sort({ createdAt: -1 }).limit(100).lean()
    return offers.map(x => ({
      id: str(x._id), productId: str(x.productId), quantity: x.quantity, unitPrice: x.unitPrice,
      status: x.status, message: x.message, expiresAt: x.expiresAt, rounds: x.rounds
    }))
  }),
  sellerNegotiations: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await sellerStore(ctx.user._id)
    const offers = await MarketNegotiation.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(100).lean()
    return offers.map(x => ({
      id: str(x._id), buyerId: str(x.buyerId), productId: str(x.productId), quantity: x.quantity,
      unitPrice: x.unitPrice, message: x.message, status: x.status, expiresAt: x.expiresAt, rounds: x.rounds
    }))
  }),
sellerRespond: protectedProcedure.input(z.object({ id: oid, action: z.enum(["ACCEPT", "DECLINE", "COUNTER"]), unitPrice: price.optional() })).mutation(async ({ ctx, input }) => {
    await limit(ctx.user._id, "respond")
    await connectDB()
    await requireExtraEnabled("negotiations")
    const { store } = await sellerStore(ctx.user._id)
    const offer = await MarketNegotiation.findOne({ _id: input.id, storeId: store._id, status: "PENDING", expiresAt: { $gt: new Date() } })
    if (!offer || str(offer.lastActorId) !== str(offer.buyerId))
      throw new TRPCError({ code: "CONFLICT", message: "Đề xuất không còn chờ phản hồi từ Seller" })
    const product = await MarketProduct.findById(offer.productId)
    if (!product)
      throw new TRPCError({ code: "NOT_FOUND" })
    const newPrice = input.action === "COUNTER" ? input.unitPrice : offer.unitPrice
    if (!newPrice || newPrice > product.price || newPrice < Math.max(1000, Math.ceil(product.price * .5)))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Giá trả lại ngoài giới hạn" })
    const status = input.action === "ACCEPT" ? "ACCEPTED" : input.action === "DECLINE" ? "DECLINED" : "COUNTERED"
const updated = await MarketNegotiation.updateOne({ _id: offer._id, status: offer.status, rounds: offer.rounds, lastActorId: offer.lastActorId }, { $set: { status, unitPrice: newPrice, lastActorId: ctx.user._id }, $inc: { rounds: 1 } })
    if (updated.modifiedCount !== 1)
      throw new TRPCError({ code: "CONFLICT" })
void createForUser(offer.buyerId, { type: "system", title: "Seller đã phản hồi đề xuất giá", content: product.name, link: "/customer/marketplace/v4" }).catch(() => { })
    return { ok: true }
  }),
buyerRespond: protectedProcedure.input(z.object({ id: oid, action: z.enum(["ACCEPT", "CANCEL", "COUNTER"]), unitPrice: price.optional() })).mutation(async ({ ctx, input }) => {
    await limit(ctx.user._id, "buyerreply")
    await connectDB()
    await requireExtraEnabled("negotiations")
    const offer = await MarketNegotiation.findOne({
      _id: input.id, buyerId: ctx.user._id,
      status: { $in: ["PENDING", "COUNTERED"] }, expiresAt: { $gt: new Date() }
    })
    if (!offer)
      throw new TRPCError({ code: "CONFLICT" })
    if (input.action !== "CANCEL" && offer.status !== "COUNTERED")
      throw new TRPCError({ code: "CONFLICT", message: "Đang chờ Seller phản hồi" })
    const product = await MarketProduct.findById(offer.productId)
    if (!product)
      throw new TRPCError({ code: "NOT_FOUND" })
    const newPrice = input.action === "COUNTER" ? input.unitPrice : offer.unitPrice
    if (!newPrice || newPrice > product.price || newPrice < Math.max(1000, Math.ceil(product.price * .5)) || offer.rounds >= 6 && input.action === "COUNTER")
      throw new TRPCError({ code: "BAD_REQUEST", message: "Giá hoặc số lượt thương lượng không hợp lệ" })
    const status = input.action === "ACCEPT" ? "ACCEPTED" : input.action === "CANCEL" ? "CANCELLED" : "PENDING"
const changed = await MarketNegotiation.updateOne({ _id: offer._id, status: offer.status, rounds: offer.rounds, lastActorId: offer.lastActorId }, { $set: { status, unitPrice: newPrice, lastActorId: ctx.user._id }, $inc: { rounds: 1 } })
    if (changed.modifiedCount !== 1)
      throw new TRPCError({ code: "CONFLICT" })
    return { ok: true }
  }),
  holdStock: protectedProcedure.input(z.object({ productId: oid, quantity: z.number().int().min(1).max(50) })).mutation(async ({ ctx, input }) => {
    await limit(ctx.user._id, "reserve")
    await connectDB()
    await requireExtraEnabled("stockReservations")
    return withMarketTransaction(async (session) => {
      const product = await MarketProduct.findOne({ _id: input.productId, status: "ACTIVE", deliveryMode: "INSTANT_STOCK" }).session(session)
      if (!product)
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chỉ giữ được kho giao ngay" })
      const store = await MarketStore.findOne({ _id: product.storeId, status: "ACTIVE" }).session(session)
      const flags = await getMarketplaceFlags(session)
if (!store || !canBuyFromStore(flags, store.ownerType, product.deliveryMode) || store.acceptingOrders === false || str(store.ownerId) === str(ctx.user._id))
        throw new TRPCError({ code: "FORBIDDEN" })
      await enforceV4CategoryPolicy(product.category, "PRODUCT", input.quantity, product.warrantyHours, product.manualHours, session)
const activeCount = await MarketStockReservation.countDocuments({ buyerId: ctx.user._id, status: "HELD", expiresAt: { $gt: new Date() } }).session(session)
      if (activeCount >= 2)
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tối đa hai lượt giữ kho đồng thời" })
      const expiresAt = new Date(Date.now() + 5 * 60000)
const reservation = new MarketStockReservation({ buyerId: ctx.user._id, productId: product._id, storeId: store._id, quantity: input.quantity, expiresAt, status: "HELD" })
      await reservation.save({ session })
      for (let i = 0; i < input.quantity; i++) {
const item = await MarketStock.findOneAndUpdate({ productId: product._id, status: "AVAILABLE" }, { $set: { status: "RESERVED", reservationId: reservation._id } }, { session, sort: { _id: 1 }, new: true })
        if (!item)
          throw new TRPCError({ code: "CONFLICT", message: "Kho vừa hết hàng, hãy thử lại" })
      }
      return { id: str(reservation._id), expiresAt }
    })
  }),
  myReservations: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const list = await MarketStockReservation.find({ buyerId: ctx.user._id }).sort({ createdAt: -1 }).limit(20).lean()
    return list.map(r => ({ id: str(r._id), productId: str(r.productId), quantity: r.quantity, expiresAt: r.expiresAt, status: r.status }))
  }),
  cancelReservation: protectedProcedure.input(z.object({ id: oid })).mutation(async ({ ctx, input }) => {
    await connectDB()
    return withMarketTransaction(async (session) => {
const r = await MarketStockReservation.findOneAndUpdate({ _id: input.id, buyerId: ctx.user._id, status: "HELD" }, { $set: { status: "CANCELLED" } }, { session, new: true })
      if (!r)
        throw new TRPCError({ code: "CONFLICT", message: "Lượt giữ đã kết thúc" })
      const held = await MarketStock.find({ reservationId: r._id, status: "RESERVED" }).select("batchId").session(session)
      await MarketStock.updateMany({ reservationId: r._id, status: "RESERVED" }, { $set: { status: "AVAILABLE" }, $unset: { reservationId: 1 } }, { session })
const quarantined = await MarketStockBatch.find({ _id: { $in: held.map(s => s.batchId).filter(Boolean) }, status: "QUARANTINED" }).select("_id").session(session)
      if (quarantined.length)
await MarketStock.updateMany({ _id: { $in: held.filter(x => quarantined.some(q => str(q._id) === str(x.batchId))).map(x => x._id) }, status: "AVAILABLE" }, { $set: { status: "DISABLED", batchQuarantined: true } }, { session })
      return { ok: true }
    })
  }),
createRecurring: protectedProcedure.input(z.object({ productId: oid, quantity: z.number().int().min(1).max(50), intervalDays: z.number().int().min(1).max(365) })).mutation(async ({ ctx, input }) => {
    await limit(ctx.user._id, "recurring")
    await connectDB()
    await requireExtraEnabled("recurringPurchases")
    const product = await MarketProduct.findOne({ _id: input.productId, status: "ACTIVE" })
    if (!product)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (await MarketRecurringPlan.countDocuments({ buyerId: ctx.user._id, status: "ACTIVE" }) >= 20)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tối đa 20 lịch hoạt động" })
    const plan = await MarketRecurringPlan.create({
      buyerId: ctx.user._id, productId: product._id, quantity: input.quantity,
      intervalDays: input.intervalDays, nextAt: nextRecurringDate(new Date(), input.intervalDays), status: "ACTIVE"
    })
    return { id: str(plan._id), nextAt: plan.nextAt }
  }),
  myRecurring: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const [plans, runs] = await Promise.all([MarketRecurringPlan.find({ buyerId: ctx.user._id }).sort({ createdAt: -1 }).limit(100).lean(),
    MarketRecurringRun.find({ buyerId: ctx.user._id }).sort({ dueAt: -1 }).limit(100).lean()])
    return {
plans: plans.map(p => ({ id: str(p._id), productId: str(p.productId), quantity: p.quantity, intervalDays: p.intervalDays, nextAt: p.nextAt, status: p.status })),
      runs: runs.map(r => ({ id: str(r._id), productId: str(r.productId), quantity: r.quantity, dueAt: r.dueAt, status: r.status }))
    }
  }),
  setRecurringStatus: protectedProcedure.input(z.object({ id: oid, status: z.enum(["ACTIVE", "PAUSED", "CANCELLED"]) })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const plan = await MarketRecurringPlan.findOne({ _id: input.id, buyerId: ctx.user._id, status: { $ne: "CANCELLED" } })
    if (!plan)
      throw new TRPCError({ code: "NOT_FOUND" })
await MarketRecurringPlan.updateOne({ _id: plan._id }, { $set: { status: input.status, ...(input.status === "ACTIVE" && plan.nextAt < new Date() ? { nextAt: nextRecurringDate(new Date(), plan.intervalDays) } : {}) } })
    return { ok: true }
  }),
  createMilestones: protectedProcedure.input(z.object({
    buyerId: oid, productId: oid, title: z.string().trim().min(5).max(140),
    milestones: z.array(z.object({ title: z.string().trim().min(3).max(140), amount: price })).min(2).max(8)
  })).mutation(async ({ ctx, input }) => {
    await limit(ctx.user._id, "milestone")
    await connectDB()
    await requireExtraEnabled("milestoneContracts")
    const { product, store } = await ownedProduct(ctx.user._id, input.productId)
    if (product.deliveryMode !== "MANUAL" || str(store.ownerId) === input.buyerId || !(await User.exists({ _id: input.buyerId, banned: { $ne: 1 } })))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Mốc chỉ dành cho sản phẩm giao thủ công và Buyer hợp lệ" })
    await enforceV4CategoryPolicy(product.category, "MILESTONE", 1, product.warrantyHours, product.manualHours)
    if (input.milestones.reduce((sum, item) => sum + item.amount, 0) > 100000000)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Giá trị hợp đồng tối đa 100 triệu" })
const c = await MarketMilestoneContract.create({ buyerId: input.buyerId, sellerId: store.ownerId, storeId: store._id, productId: product._id, title: input.title, milestones: input.milestones, status: "PROPOSED" })
    return { id: str(c._id) }
  }),
  buyerMilestones: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const contracts = await MarketMilestoneContract.find({ buyerId: ctx.user._id }).sort({ createdAt: -1 }).limit(50).lean()
    return contracts.map(c => ({
      id: str(c._id), title: c.title, productId: str(c.productId), status: c.status,
      milestones: c.milestones.map(m => ({ id: str(m._id), title: m.title, amount: m.amount, orderId: m.orderId ? str(m.orderId) : null }))
    }))
  }),
  sellerMilestones: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await sellerStore(ctx.user._id)
    const contracts = await MarketMilestoneContract.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(50).lean()
    return contracts.map(c => ({
      id: str(c._id), buyerId: str(c.buyerId), title: c.title, productId: str(c.productId), status: c.status,
      milestones: c.milestones.map(m => ({ id: str(m._id), title: m.title, amount: m.amount, orderId: m.orderId ? str(m.orderId) : null }))
    }))
  }),
  buyerDecideMilestones: protectedProcedure.input(z.object({ id: oid, action: z.enum(["ACCEPT", "DECLINE"]) })).mutation(async ({ ctx, input }) => {
    await connectDB()
    await requireExtraEnabled("milestoneContracts")
const change = await MarketMilestoneContract.updateOne({ _id: input.id, buyerId: ctx.user._id, status: "PROPOSED" }, { $set: { status: input.action === "ACCEPT" ? "ACCEPTED" : "CANCELLED" } })
    if (change.modifiedCount !== 1)
      throw new TRPCError({ code: "CONFLICT", message: "Hợp đồng không còn chờ xác nhận" })
    return { ok: true }
  }),
  importBatch: protectedProcedure.input(z.object({
    productId: oid, label: z.string().trim().min(3).max(100),
    lines: z.array(z.string().trim().min(1).max(3000)).min(1).max(100)
  })).mutation(async ({ ctx, input }) => {
    await limit(ctx.user._id, "batch")
    await connectDB()
    await requireExtraEnabled("stockBatches")
    const { product, store } = await ownedProduct(ctx.user._id, input.productId)
    if (product.deliveryMode !== "INSTANT_STOCK")
      throw new TRPCError({ code: "BAD_REQUEST", message: "Chỉ hàng từ kho hỗ trợ theo lô" })
    const secret = process.env.MARKETPLACE_STOCK_HASH_SECRET || process.env.ENCRYPTION_KEY
    if (!secret)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thiếu khóa mã hóa kho" })
    const values = [...new Set(input.lines)]
    const result = await withMarketTransaction(async (session) => {
      const batch = new MarketStockBatch({
        productId: product._id, storeId: store._id, createdBy: ctx.user._id,
        label: input.label, addedCount: 0, duplicateCount: 0, status: "ACTIVE"
      })
      await batch.save({ session })
      const ops = values.map(line => ({
        updateOne: {
          filter: { storeId: store._id, contentHash: createHmac("sha256", secret).update(line).digest("hex") },
          update: {
            $setOnInsert: {
              productId: product._id, storeId: store._id, contentHash: createHmac("sha256", secret).update(line).digest("hex"),
              encryptedContent: encryptValue(line)!, status: "AVAILABLE" as const, batchId: batch._id
            }
          }, upsert: true
        }
      }))
      const changed = await MarketStock.bulkWrite(ops, { session })
      batch.addedCount = changed.upsertedCount
      batch.duplicateCount = input.lines.length - changed.upsertedCount
      await batch.save({ session })
      await MarketOperationAudit.create([{
        actorId: ctx.user._id, storeId: store._id, entityType: "BATCH", entityId: batch._id,
        action: "IMPORT", after: { added: batch.addedCount, duplicates: batch.duplicateCount }
      }], { session })
      return { id: str(batch._id), added: batch.addedCount, duplicates: batch.duplicateCount }
    })
    return result
  }),
  batchTrace: protectedProcedure.input(z.object({ id: oid })).query(async ({ ctx, input }) => {
    await connectDB()
    const { store } = await sellerStore(ctx.user._id)
    const batch = await MarketStockBatch.findOne({ _id: input.id, storeId: store._id }).lean()
    if (!batch)
      throw new TRPCError({ code: "NOT_FOUND" })
    const stocks = await MarketStock.find({ batchId: batch._id }).select("_id status orderId").limit(200).lean()
return { batchId: str(batch._id), truncated: stocks.length === 200, stocks: stocks.map(x => ({ id: str(x._id), status: x.status, orderId: x.orderId ? str(x.orderId) : null })) }
  }),
  sellerBatches: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await sellerStore(ctx.user._id)
    const batches = await MarketStockBatch.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(100).lean()
    return batches.map(b => ({
      id: str(b._id), productId: str(b.productId), label: b.label, added: b.addedCount, duplicates: b.duplicateCount,
      status: b.status, createdAt: b.createdAt
    }))
  }),
  quarantineBatch: protectedProcedure.input(z.object({ id: oid, quarantine: z.boolean() })).mutation(async ({ ctx, input }) => {
    await connectDB()
    await requireExtraEnabled("stockBatches")
    const { store } = await sellerStore(ctx.user._id)
    return withMarketTransaction(async (session) => {
      const status = input.quarantine ? "QUARANTINED" : "ACTIVE"
      const prior = await MarketStockBatch.findOneAndUpdate({
        _id: input.id, storeId: store._id,
        status: input.quarantine ? "ACTIVE" : "QUARANTINED"
      }, { $set: { status } }, { session, new: true })
      if (!prior)
        throw new TRPCError({ code: "CONFLICT" })
      const stocks = input.quarantine
        ? await MarketStock.updateMany({ batchId: prior._id, status: "AVAILABLE" }, { $set: { status: "DISABLED", batchQuarantined: true } }, { session })
: await MarketStock.updateMany({ batchId: prior._id, status: "DISABLED", batchQuarantined: true }, { $set: { status: "AVAILABLE" }, $unset: { batchQuarantined: 1 } }, { session })
      await MarketOperationAudit.create([{
        actorId: ctx.user._id, storeId: store._id, entityType: "BATCH", entityId: prior._id,
        action: input.quarantine ? "QUARANTINE" : "RESTORE", after: { affected: stocks.modifiedCount }
      }], { session })
      return { affected: stocks.modifiedCount }
    })
  }),
  setPricingRule: protectedProcedure.input(z.object({
    productId: oid, minPrice: price, maxPrice: price, targetPrice: price,
    stockBelow: z.number().int().min(0).max(100000), mode: z.enum(["SUGGEST", "AUTO"]), active: z.boolean()
  })).mutation(async ({ ctx, input }) => {
    await connectDB()
    await requireExtraEnabled("sellerAutomation")
    const { store, product } = await ownedProduct(ctx.user._id, input.productId)
    if (input.minPrice > input.targetPrice || input.targetPrice > input.maxPrice)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Giá mục tiêu phải nằm trong phạm vi đã khai báo" })
await MarketPricingRule.updateOne({ productId: product._id }, { $set: { ...input, storeId: store._id, createdBy: ctx.user._id } }, { upsert: true, runValidators: true })
await MarketOperationAudit.create({ storeId: store._id, actorId: ctx.user._id, entityType: "PRICE_RULE", entityId: product._id, action: "UPSERT", after: input })
    return { ok: true }
  }),
  sellerRules: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await sellerStore(ctx.user._id)
    const [rules, notices] = await Promise.all([MarketPricingRule.find({ storeId: store._id }).sort({ createdAt: -1 }).lean(),
    MarketAutomationNotice.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(50).lean()])
    return {
rules: rules.map(r => ({ id: str(r._id), productId: str(r.productId), targetPrice: r.targetPrice, minPrice: r.minPrice, maxPrice: r.maxPrice, stockBelow: r.stockBelow, mode: r.mode, active: r.active })),
      notices: notices.map(n => ({ id: str(n._id), productId: str(n.productId), message: n.message }))
    }
  }),
  sellerAudit: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await sellerStore(ctx.user._id)
    const rows = await MarketOperationAudit.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(100).lean()
    return rows.map(r => ({ id: str(r._id), actorId: str(r.actorId), entityType: r.entityType, action: r.action, createdAt: r.createdAt }))
  }),
  setProductCost: protectedProcedure.input(z.object({ productId: oid, unitCost: z.number().int().min(0).max(100000000) })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const { store, product, isOwner } = await ownedProduct(ctx.user._id, input.productId)
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ chủ gian hàng được khai báo giá vốn" })
    const previous = await MarketProductCost.findOne({ productId: product._id, storeId: store._id }).lean()
await MarketProductCost.updateOne({ productId: product._id, storeId: store._id }, { $set: { unitCost: input.unitCost, updatedBy: ctx.user._id } }, { upsert: true, runValidators: true })
    await MarketOperationAudit.create({
      storeId: store._id, actorId: ctx.user._id, entityType: "COST", entityId: product._id,
      action: "SET_COST", before: { unitCost: previous?.unitCost ?? null }, after: { unitCost: input.unitCost }
    })
    return { ok: true }
  }),
  myCosts: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store, isOwner } = await sellerStore(ctx.user._id)
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Dữ liệu giá vốn chỉ dành cho chủ gian hàng" })
    const costs = await MarketProductCost.find({ storeId: store._id }).lean()
    return costs.map(c => ({ productId: str(c.productId), unitCost: c.unitCost }))
  }),
  sellerProfit: protectedProcedure.input(z.object({ days: z.number().int().min(1).max(365).default(30) }).prefault({})).query(async ({ ctx, input }) => {
    await connectDB()
    const { store, isOwner } = await sellerStore(ctx.user._id)
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN", message: "Lợi nhuận chỉ dành cho chủ gian hàng" })
    // Use actual settlement records, not the value of orders still held or disputed.
    const { MarketSettlement } = await import("@/features/marketplace/finance-models")
    const settled = await MarketSettlement.find({ storeId: store._id, settledAt: { $gte: new Date(Date.now() - input.days * 86400000) } }).lean()
    const orders = await MarketOrder.find({ _id: { $in: settled.map(s => s.orderId) }, storeId: store._id }).select("_id quantity costSnapshot").lean()
    const gross = settled.reduce((sum, s) => sum + s.gross, 0)
    const fees = settled.reduce((sum, s) => sum + s.fee, 0)
    const net = settled.reduce((sum, s) => sum + s.net, 0)
    const costsKnown = orders.every(o => o.costSnapshot !== undefined && o.costSnapshot !== null)
    const costTotal = orders.reduce((sum, o) => sum + (o.costSnapshot ?? 0) * o.quantity, 0)
    return {
      orders: settled.length, gross, fees, net, costTotal: costsKnown ? costTotal : null,
      estimatedProfit: costsKnown ? net - costTotal : null,
note: costsKnown ? "Ước tính theo giá vốn Seller khai báo tại thời điểm mua, chưa gồm chi phí quảng cáo và công nợ khác" : "Có đơn chưa khai báo giá vốn khi checkout; không ước tính lợi nhuận thiếu cơ sở"
    }
  }),
})
export const adminMarketplaceV4Router = createTRPCRouter({
  qualityPolicies: adminProcedure.query(async () => {
    await connectDB()
    return (await MarketCategoryPolicy.find().sort({ category: 1 }).lean()).map(p => ({
      category: p.category, enabled: p.enabled,
      wholesaleAllowed: p.wholesaleAllowed, negotiationAllowed: p.negotiationAllowed, milestoneAllowed: p.milestoneAllowed,
maxQuantity: p.maxQuantity, minWarrantyHours: p.minWarrantyHours, maxManualHours: p.maxManualHours, lowStockThreshold: p.lowStockThreshold ?? 0, overdueAlertHours: p.overdueAlertHours ?? 24
    }))
  }),
  savePolicy: adminProcedure.input(z.object({
    category: z.string().trim().min(2).max(80), enabled: z.boolean(),
    wholesaleAllowed: z.boolean(), negotiationAllowed: z.boolean(), milestoneAllowed: z.boolean(),
    maxQuantity: z.number().int().min(1).max(500), minWarrantyHours: z.number().int().min(0).max(2160),
    maxManualHours: z.number().int().min(1).max(168),
    lowStockThreshold: z.number().int().min(0).max(100000), overdueAlertHours: z.number().int().min(1).max(720)
  })).mutation(async ({ ctx, input }) => {
    await connectDB()
    await requireExtraEnabled("qualityPolicies")
    await MarketCategoryPolicy.updateOne({ category: input.category }, { $set: { ...input, updatedBy: ctx.user._id } }, { upsert: true, runValidators: true })
    await MarketOperationAudit.create({ actorId: ctx.user._id, entityType: "CATEGORY", entityId: new Types.ObjectId(), action: "SAVE_POLICY", after: input })
    return { ok: true }
  }),
  qualityAlerts: adminProcedure.query(async () => {
    await connectDB()
    const list = await MarketQualityAlert.find().sort({ createdAt: -1 }).limit(100).lean()
    return list.map(x => ({ id: str(x._id), kind: x.kind, category: x.category, message: x.message, status: x.status, createdAt: x.createdAt }))
  }),
  acknowledgeAlert: adminProcedure.input(z.object({ id: oid })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const updated = await MarketQualityAlert.updateOne({ _id: input.id, status: "OPEN" }, { $set: { status: "ACKNOWLEDGED", acknowledgedBy: ctx.user._id } })
    if (updated.modifiedCount !== 1)
      throw new TRPCError({ code: "CONFLICT" })
    await MarketOperationAudit.create({ actorId: ctx.user._id, entityType: "QUALITY_ALERT", entityId: input.id, action: "ACKNOWLEDGE" })
    return { ok: true }
  }),
  activity: adminProcedure.query(async () => {
    await connectDB()
    const items = await MarketOperationAudit.find().sort({ createdAt: -1 }).limit(100).lean()
    return items.map(x => ({ id: str(x._id), actorId: str(x.actorId), entityType: x.entityType, action: x.action, createdAt: x.createdAt }))
  }),
})

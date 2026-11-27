import { escrowDeadline, DEFAULT_ESCROW_HOURS } from "@/features/marketplace/escrow-policy.mjs"
import { assertPublicSupplierHost, requestSupplierJson } from "@/features/marketplace/supplier-network.mjs"
import { canPurchaseSupplierProduct } from "@/features/marketplace/policies.mjs"
import { Schema, type Document, Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { TRPCError } from "@trpc/server"
import { MarketOrder, MarketProduct, MarketStore } from "@/features/marketplace/models"
import { MarketSupplier, readShopclone7, validateSupplierOrigin, type IMarketSupplier } from "@/features/marketplace/supplier"
import { ensureOfficialMarketStore } from "@/features/marketplace/official-store"
import { decryptValue, encryptValue } from "@/lib/encryption"
import { releaseBalanceReservationAtomic, consumeBalanceReservationAtomic, logBalanceChange } from "@/services/balance.service"
export interface IMarketSupplierMapping extends Document {
  productId: Types.ObjectId
  supplierId: Types.ObjectId
  remoteProductId: string
  sourcePrice: number
  markupBps: number
  maxSourcePrice: number
  remoteStock: number
  lastSyncedAt: Date
  active: boolean
}
const mapSchema = new Schema<IMarketSupplierMapping>({
  productId: { type: Schema.Types.ObjectId, required: true, unique: true },
  supplierId: { type: Schema.Types.ObjectId, required: true, index: true },
  remoteProductId: { type: String, required: true, maxlength: 100 },
  sourcePrice: { type: Number, required: true, min: 0 },
  maxSourcePrice: { type: Number, required: true, min: 0 },
  markupBps: { type: Number, required: true, min: 0, max: 100000 },
  remoteStock: { type: Number, default: 0, min: 0 },
  lastSyncedAt: { type: Date, required: true },
  active: { type: Boolean, default: false },
}, { timestamps: true, versionKey: false })
mapSchema.index({ supplierId: 1, remoteProductId: 1 }, { unique: true })
export const MarketSupplierMapping = registerModel<IMarketSupplierMapping>("MarketplaceSupplierMapping", mapSchema)
export interface IMarketSupplierAttempt extends Document {
  orderId: Types.ObjectId
  supplierId: Types.ObjectId
  status: "PREPARED" | "SENDING" | "UNKNOWN" | "CONFIRMED" | "DELIVERED" | "REJECTED"
  encryptedResponse?: string
  providerOrderId?: string
  errorCode?: string
  sentAt?: Date
  createdAt: Date
  finishedAt?: Date
  reconciledAt?: Date
  reconciledBy?: Types.ObjectId
  reconciliationNote?: string
}
const attemptSchema = new Schema<IMarketSupplierAttempt>({
  orderId: { type: Schema.Types.ObjectId, required: true, unique: true },
  supplierId: { type: Schema.Types.ObjectId, required: true },
  status: { type: String, enum: ["PREPARED", "SENDING", "UNKNOWN", "CONFIRMED", "DELIVERED", "REJECTED"], default: "PREPARED" },
  encryptedResponse: { type: String, select: false },
  providerOrderId: { type: String, maxlength: 160 },
  errorCode: { type: String, maxlength: 160 },
  sentAt: Date, finishedAt: Date,
  reconciledAt: Date,
  reconciledBy: Schema.Types.ObjectId,
  reconciliationNote: { type: String, maxlength: 1000 },
}, { timestamps: true, versionKey: false })
attemptSchema.index({ status: 1, createdAt: 1 })
export const MarketSupplierAttempt = registerModel<IMarketSupplierAttempt>("MarketplaceSupplierAttempt", attemptSchema)
export function parseRemoteProducts(data: any) {
  const categories = Array.isArray(data?.categories) ? data.categories : []
  const products: Array<{
    id: string
    name: string
    category: string
    price: number
    stock: number
    description: string
  }> = []
  for (const c of categories.slice(0, 100)) {
    for (const p of (Array.isArray(c?.products) ? c.products : []).slice(0, 1000)) {
      const id = String(p.id ?? "").trim()
      const price = Number(p.price)
      const stock = Number(p.amount)
      if (!id || id.length > 100 || !Number.isSafeInteger(price) || price < 0 || !Number.isFinite(stock) || stock < 0)
        continue
      products.push({
        id, name: String(p.name ?? "").slice(0, 160), category: String(c.name ?? "MMO").slice(0, 80),
        price, stock: Math.floor(stock), description: String(p.description ?? "").slice(0, 4900)
      })
    }
  }
  return products
}
/** This provider has NO documented idempotency key: NEVER automatically retry an attempt after SENDING. */
async function buyOnce(supplier: IMarketSupplier, remoteProductId: string, quantity: number) {
  const origin = validateSupplierOrigin(supplier.origin)
  // External purchase is NOT retried on a network ambiguity.
  await assertPublicSupplierHost(origin)
  const apiKey = decryptValue(supplier.encryptedApiKey)
  if (!apiKey)
    throw new Error("MISSING_API_KEY")
  const body = new URLSearchParams({ action: "buyProduct", id: remoteProductId, amount: String(quantity), coupon: "", api_key: apiKey })
  let data: any
  let httpStatus: number
  try {
    const result = await requestSupplierJson(new URL("/api/buy_product", origin).toString(), {
      method: "POST", body: body.toString(), timeoutMs: 15000, maxBytes: 250000,
    })
    data = result.data
    httpStatus = result.status
  }
  catch {
    return { outcome: "UNKNOWN" as const, errorCode: "NETWORK_TIMEOUT_OR_INVALID_RESPONSE" }
  }
  if (data?.status === "success") {
    const items = data.data
    if (!Array.isArray(items) || items.length !== quantity || !items.every((x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 3000)) {
      return { outcome: "UNKNOWN" as const, errorCode: "PARTIAL_OR_INVALID_DELIVERY" }
    }
    return { outcome: "SUCCESS" as const, items: items as string[], providerOrderId: String(data.trans_id ?? "").slice(0, 160) }
  }
  // Explicitly rejected request with no remote order ID or goods.
  if (httpStatus === 200 && data?.status === "error" && !data?.trans_id && !data?.data)
    return { outcome: "REJECTED" as const, errorCode: `REJECTED_HTTP_${httpStatus}` }
  return { outcome: "UNKNOWN" as const, errorCode: `UNCLEAR_HTTP_${httpStatus}` }
}
/** Finish a verified purchase without sending an external network request again. */
export async function finalizeConfirmedPurchase(orderId: string) {
  const order = await MarketOrder.findById(orderId)
  const attempt = await MarketSupplierAttempt.findOne({ orderId, status: "CONFIRMED" }).select("+encryptedResponse")
  if (!order || !attempt || !attempt.encryptedResponse)
    throw new TRPCError({ code: "CONFLICT", message: "Chưa có phản hồi mua API đã xác nhận" })
  if (order.status === "DELIVERED")
    return { status: "DELIVERED" }
  if (!["PROCESSING", "RECONCILING"].includes(order.status) || !["RESERVED", "CHARGED"].includes(order.paymentStatus))
    throw new TRPCError({ code: "CONFLICT", message: "Đơn API không còn trong trạng thái chờ giao" })
  // Provider output was durably encrypted before charge. Idempotent consume handles crash on retry.
  if (order.status === "RECONCILING")
    await MarketOrder.updateOne({ _id: order._id, status: "RECONCILING" }, { $set: { status: "PROCESSING" } })
  const charged = await consumeBalanceReservationAtomic(order.buyerId, order.total, order.referenceId)
  if (!charged) {
    await MarketOrder.updateOne({ _id: orderId }, { $set: { status: "RECONCILING" } })
    return { status: "RECONCILING" }
  }
  if (!charged.idempotent)
    logBalanceChange({
      userId: order.buyerId, moneyBefore: charged.moneyBefore,
      moneyAfter: charged.moneyAfter, moneyChange: -order.total, content: `Mua tài nguyên API MMO #${orderId}`, module: "marketplace", orderId
    })
  const deliveredAt = new Date()
  await MarketOrder.updateOne({ _id: order._id, status: "PROCESSING" }, {
    $set: { encryptedDelivery: attempt.encryptedResponse, paymentStatus: "CHARGED", status: "DELIVERED", deliveredAt,
      reviewDeadlineAt: escrowDeadline(deliveredAt, order.escrowHours ?? DEFAULT_ESCROW_HOURS) },
  })
  await MarketSupplierAttempt.updateOne({ _id: attempt._id, status: "CONFIRMED" }, { $set: { status: "DELIVERED", finishedAt: new Date() } })
  return { status: "DELIVERED" }
}
export async function processSupplierOrder(orderId: string) {
  if (process.env.MARKETPLACE_ENABLE_LIVE_API_PURCHASES !== "true")
    return { status: "DISABLED" }
  const order = await MarketOrder.findById(orderId)
  if (!order || order.deliveryMode !== "SUPPLIER_API" || order.status !== "PROCESSING" || order.paymentStatus !== "RESERVED")
    return { status: "SKIPPED" }
  const existing = await MarketSupplierAttempt.findOne({ orderId: order._id })
  if (existing) {
    if (existing.status === "CONFIRMED")
      return finalizeConfirmedPurchase(orderId)
    if (existing.status === "SENDING" &&
      Date.now() - (existing.sentAt?.getTime() || existing.createdAt.getTime()) > 120000) {
      // No idempotency key in ShopClone7: it might have purchased remotely.
      // Mark ambiguous once; NEVER send the purchase a second time.
await MarketSupplierAttempt.updateOne({ _id: existing._id, status: "SENDING" }, { $set: { status: "UNKNOWN", errorCode: "UNCONFIRMED_AFTER_WORKER_CRASH", finishedAt: new Date() } })
      await MarketOrder.updateOne({ _id: order._id, status: "PROCESSING" }, { $set: { status: "RECONCILING" } })
      return { status: "RECONCILING" }
    }
    if (existing.status !== "PREPARED")
      return { status: existing.status }
    // PREPARED is safe to resume: by design the remote request can only
    // start after the atomic PREPARED -> SENDING transition.
  }
  const cancelBeforeSend = async (code: string) => {
    const released = await releaseBalanceReservationAtomic(order.buyerId, order.total, order.referenceId)
    await MarketOrder.updateOne({ _id: order._id, status: "PROCESSING" }, {
      $set: {
        status: released ? "CANCELLED" : "RECONCILING", paymentStatus: released ? "RELEASED" : "RESERVED",
      }
    })
    return { status: released ? "CANCELLED" : "RECONCILING", reason: code }
  }
  // Defence in depth: the supplier worker MUST reject any tampered/non-official
  // product, even if a mapping was inserted by a previous bug or migration.
  const official = await ensureOfficialMarketStore()
  const shop = await MarketStore.findOne({ _id: order.storeId, slug: "vnhost-official", status: "ACTIVE", ownerType: "SYSTEM" })
  const item = await MarketProduct.findById(order.productId).select("storeId ownerId deliveryMode").lean()
  if (!shop || !item || String(official._id) !== String(shop._id) ||
    !canPurchaseSupplierProduct({
      storeSlug: shop.slug, storeType: shop.ownerType,
      deliveryMode: item.deliveryMode, ownerMatches: String(item.storeId) === String(shop._id)
    })) {
    return cancelBeforeSend("UNAUTHORIZED_SUPPLIER_PRODUCT")
  }
  const mapping = await MarketSupplierMapping.findOne({ productId: order.productId, active: true })
  if (!mapping)
    return cancelBeforeSend("NO_ACTIVE_MAPPING")
  const supplier = await MarketSupplier.findOne({ _id: mapping.supplierId, active: true }).select("+encryptedApiKey")
  if (!supplier)
    return cancelBeforeSend("NO_ACTIVE_SUPPLIER")
  // Validate the supplier's live price/stock before starting a non-idempotent API purchase.
  try {
    const live = parseRemoteProducts(await readShopclone7(supplier, "products.php")).find(p => p.id === mapping.remoteProductId)
    if (!live || live.stock < order.quantity || live.price > mapping.maxSourcePrice)
      return cancelBeforeSend("SOURCE_UNAVAILABLE_OR_PRICE_CHANGED")
  }
  catch {
    return { status: "SOURCE_LOOKUP_FAILED" }
  }
  if (!existing) {
    try {
      await MarketSupplierAttempt.create({ orderId: order._id, supplierId: supplier._id, status: "PREPARED" })
    }
    catch (e) {
      if ((e as {
        code?: number
      }).code === 11000)
        return { status: "ALREADY_ATTEMPTED" }
      throw e
    }
  }
const lock = await MarketSupplierAttempt.findOneAndUpdate({ orderId: order._id, status: "PREPARED" }, { $set: { status: "SENDING", sentAt: new Date() } }, { new: true })
  if (!lock)
    return { status: "ALREADY_SENDING" }
  let result: Awaited<ReturnType<typeof buyOnce>>
  try {
    result = await buyOnce(supplier, mapping.remoteProductId, order.quantity)
  }
  catch {
    result = { outcome: "UNKNOWN", errorCode: "UNEXPECTED_PROVIDER_EXCEPTION" }
  }
  if (result.outcome === "SUCCESS") {
    // If this write crashes, state stays SENDING, to be reviewed instead of double buying.
    const encrypted = encryptValue(result.items.map((v, i) => `${i + 1}. ${v}`).join("\n"))
await MarketSupplierAttempt.updateOne({ _id: lock._id, status: "SENDING" }, { $set: { status: "CONFIRMED", encryptedResponse: encrypted, providerOrderId: result.providerOrderId } })
    return finalizeConfirmedPurchase(orderId)
  }
  if (result.outcome === "REJECTED") {
    // No remote order/data returned; release held funds. If release fails, escalate for manual reconciliation.
    const released = await releaseBalanceReservationAtomic(order.buyerId, order.total, order.referenceId)
await MarketOrder.updateOne({ _id: order._id }, { $set: { status: released ? "CANCELLED" : "RECONCILING", paymentStatus: released ? "RELEASED" : "RESERVED" } })
await MarketSupplierAttempt.updateOne({ _id: lock._id }, { $set: { status: released ? "REJECTED" : "UNKNOWN", errorCode: result.errorCode, finishedAt: new Date() } })
    return { status: released ? "REJECTED" : "RECONCILING" }
  }
  await MarketSupplierAttempt.updateOne({ _id: lock._id }, { $set: { status: "UNKNOWN", errorCode: result.errorCode, finishedAt: new Date() } })
  await MarketOrder.updateOne({ _id: order._id }, { $set: { status: "RECONCILING" } })
  return { status: "RECONCILING" }
}

import { createHash } from "node:crypto"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { ProxyInstance, ProxyOrder, ProxyProduct, type ProxyOrderStatus } from "@/models/proxy.model"
import { User } from "@/models/user.model"
import { connectDB } from "@/lib/db"
import { encryptValue, decryptValue } from "@/lib/encryption"
import { logger } from "@/lib/logger"
import { reserveBalanceAtomic, releaseBalanceReservationAtomic, settleBalanceReservationAtomic, logBalanceChange, } from "@/services/balance.service"
import { buyCloudNestProxy, CloudNestProxyError, listCloudNestProxyProducts, quoteCloudNestProxy, } from "@/services/providers/proxy.client"
export type ProxyType = "http" | "socks5"
type ProxyPurchaseInput = {
  product: string
  days: number
  quantity: number
  type: ProxyType
  username?: string
  password?: string
  idempotencyKey: string
}
function fingerprint(input: Omit<ProxyPurchaseInput, "idempotencyKey">) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex")
}
function safeInt(value: unknown, fallback = 0) {
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback
}
function getTier(product: any, days: number) {
  return (product.tiers || []).find((tier: any) => days >= Number(tier.minDays) && days <= Number(tier.maxDays))
}
function saleRate(product: any, sourceRate: number) {
  return Math.ceil(sourceRate * (1 + Number(product.markupPercent || 0) / 100) + Number(product.markupFixedPerDayVnd || 0))
}
function parseProviderDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim())
    return null
  const raw = value.trim().replace(" ", "T")
  // CloudNest examples use Vietnam-local timestamps without an offset.
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : `${raw}+07:00`
  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}
function serializeProduct(product: any) {
  const tiers = (product.tiers || []).map((tier: any) => ({
    minDays: Number(tier.minDays),
    maxDays: Number(tier.maxDays),
    sourcePricePerDayVnd: Number(tier.pricePerDayVnd),
    pricePerDayVnd: saleRate(product, Number(tier.pricePerDayVnd)),
  }))
  return {
    id: String(product._id),
    providerProductId: product.providerProductId,
    code: product.code,
    name: product.name,
    category: product.category,
    dedicated: Boolean(product.dedicated),
    minDays: Number(product.minDays),
    maxDays: Number(product.maxDays),
    maxQuantity: Number(product.maxQuantity),
    typeChangeFeeVnd: Number(product.typeChangeFeeVnd || 0),
    typeChangeSellFeeVnd: Number(product.typeChangeSellFeeVnd || 0),
    effectiveTypeChangeSellFeeVnd: Math.max(Number(product.typeChangeFeeVnd || 0), Number(product.typeChangeSellFeeVnd || 0)),
    markupPercent: Number(product.markupPercent || 0),
    markupFixedPerDayVnd: Number(product.markupFixedPerDayVnd || 0),
    tiers,
    visible: Boolean(product.visible),
    providerEnabled: Boolean(product.providerEnabled),
    syncedAt: product.syncedAt ?? null,
  }
}
// Customer-facing catalog intentionally omits provider cost and markup settings.
function serializeSellableProduct(product: any) {
  const internal = serializeProduct(product)
  return {
    id: internal.id,
    code: internal.code,
    name: internal.name,
    category: internal.category,
    dedicated: internal.dedicated,
    minDays: internal.minDays,
    maxDays: internal.maxDays,
    maxQuantity: internal.maxQuantity,
    tiers: internal.tiers.map((tier: any) => ({
      minDays: tier.minDays,
      maxDays: tier.maxDays,
      pricePerDayVnd: tier.pricePerDayVnd,
    })),
  }
}
export async function listSellableProxyProducts() {
  await connectDB()
  const products = await ProxyProduct.find({ visible: true, providerEnabled: true }).sort({ category: 1, name: 1 }).lean() as any[]
  return products.map(serializeSellableProduct)
}
async function buildProxyQuote(input: {
  product: string
  days: number
  quantity: number
  type: ProxyType
}) {
  await connectDB()
  const product = await ProxyProduct.findOne({
    $or: [{ code: input.product }, { providerProductId: input.product }],
    visible: true,
    providerEnabled: true,
  }).lean() as any
  if (!product)
    throw new TRPCError({ code: "NOT_FOUND", message: "Sản phẩm Proxy không tồn tại hoặc đang tạm ngừng bán" })
  if (!Number.isSafeInteger(input.days) || input.days < product.minDays || input.days > product.maxDays) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Số ngày thuê phải từ ${product.minDays} đến ${product.maxDays} ngày` })
  }
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > product.maxQuantity) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Số lượng phải từ 1 đến ${product.maxQuantity}` })
  }
  const tier = getTier(product, input.days)
  if (!tier)
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Sản phẩm chưa cấu hình giá cho thời hạn này" })
  let providerQuote: any
  try {
    providerQuote = await quoteCloudNestProxy({
      product: product.code,
      days: input.days,
      quantity: input.quantity,
      type: input.type,
    })
  }
  catch (error) {
    if (error instanceof CloudNestProxyError && error.status === 402) {
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Tài khoản CloudNest của VNHOST không đủ số dư để báo giá Proxy. Vui lòng thử lại sau." })
    }
    if (error instanceof CloudNestProxyError && error.status === 429) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "CloudNest đang giới hạn thao tác Proxy. Vui lòng đợi một phút rồi thử lại." })
    }
    throw error
  }
  if (providerQuote?.affordable === false) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Tài khoản CloudNest của VNHOST hiện không đủ số dư để xử lý đơn Proxy. Vui lòng thử lại sau." })
  }
  const sourceRate = safeInt(providerQuote?.price_per_day_vnd, Number(tier.pricePerDayVnd))
  const sourceTotal = safeInt(providerQuote?.total_vnd, sourceRate * input.days * input.quantity)
  const retailRate = saleRate(product, sourceRate)
  const retailTotal = retailRate * input.days * input.quantity
  return {
    product: product.code,
    productName: product.name,
    category: product.category,
    dedicated: Boolean(product.dedicated),
    days: input.days,
    quantity: input.quantity,
    type: input.type,
    sourcePricePerDayVnd: sourceRate,
    pricePerDayVnd: retailRate,
    sourceTotalVnd: sourceTotal,
    totalVnd: retailTotal,
  }
}
export async function quoteProxyPurchase(input: {
  product: string
  days: number
  quantity: number
  type: ProxyType
}) {
  const quote = await buildProxyQuote(input)
  // Never expose CloudNest wallet balance, provider cost, or VNHOST margin to customers.
  return {
    product: quote.product,
    productName: quote.productName,
    category: quote.category,
    dedicated: quote.dedicated,
    days: quote.days,
    quantity: quote.quantity,
    type: quote.type,
    pricePerDayVnd: quote.pricePerDayVnd,
    totalVnd: quote.totalVnd,
  }
}
function responseProxyList(payload: any): any[] {
  return Array.isArray(payload?.proxies) ? payload.proxies : Array.isArray(payload?.data?.proxies) ? payload.data.proxies : []
}
async function releaseOrderReservation(order: any, reason: string) {
  const released = await releaseBalanceReservationAtomic(order.userId, order.totalPrice, String(order._id))
  if (!released) {
    await ProxyOrder.updateOne({ _id: order._id }, {
      $set: { status: "reconciliation_required", paymentStatus: "reservation_pending", providerMessage: `${reason} — không giải phóng được khoản giữ ví, cần đối soát.` },
    })
    return false
  }
  await ProxyOrder.updateOne({ _id: order._id }, {
    $set: { status: "failed", paymentStatus: "released", balanceReservationStatus: "released", providerMessage: reason },
  })
  return true
}
async function saveProviderProxies(order: any, proxies: any[]) {
  if (!proxies.length)
    return 0
  const operations = proxies.map((proxy) => {
    const providerProxyId = String(proxy?.id ?? "").trim()
    if (!providerProxyId)
      return null
    const update = {
      userId: order.userId,
      orderId: order._id,
      providerProxyId,
      ip: String(proxy.ip ?? ""),
      port: Number(proxy.port),
      type: proxy.type === "socks5" ? "socks5" : "http",
      username: String(proxy.username ?? ""),
      passwordEnc: encryptValue(String(proxy.password ?? "")),
      status: String(proxy.status ?? "active"),
      expiresAt: parseProviderDate(proxy.expires_at),
      daysLeft: safeInt(proxy.days_left),
      autoRenew: false,
      dedicated: Boolean(proxy.dedicated ?? order.dedicated),
      health: ["healthy", "unhealthy", "unknown"].includes(String(proxy.health)) ? proxy.health : "unknown",
      check: proxy.check && typeof proxy.check === "object" ? proxy.check : null,
      providerProductCode: order.productCode,
    }
    if (!update.ip || !update.port || !update.username)
      return null
    return {
      updateOne: {
        // Include owner and order in the atomic upsert filter. A preflight read
        // alone is not sufficient under concurrent deliveries: a duplicate
        // provider ID must never transfer an existing Proxy to another user.
        filter: {
          providerProxyId,
          $or: [
            { userId: order.userId, orderId: order._id },
            { userId: { $exists: false }, orderId: { $exists: false } },
          ],
        },
        update: { $set: update },
        upsert: true,
      },
    }
  }).filter(Boolean) as any[]
  if (!operations.length)
    return 0
  const providerIds = operations.map((operation: any) => operation.updateOne.filter.providerProxyId)
  if (new Set(providerIds).size !== providerIds.length) {
    throw new Error("CloudNest trả về Proxy ID trùng lặp trong cùng một đơn; cần đối soát, không ghi nhận số lượng sai.")
  }
  const existing = await ProxyInstance.find({ providerProxyId: { $in: providerIds } })
    .select("providerProxyId userId orderId")
    .lean() as any[]
  const conflicts = existing.filter((item: any) => String(item.userId) !== String(order.userId) || String(item.orderId) !== String(order._id))
  if (conflicts.length) {
    throw new Error("CloudNest trả về Proxy ID đã được gắn với đơn hàng/tài khoản khác; cần đối soát, không ghi đè chủ sở hữu.")
  }
  await ProxyInstance.bulkWrite(operations, { ordered: false })
  return operations.length
}
export async function buyProxyForUser(userId: Types.ObjectId | string, input: ProxyPurchaseInput) {
  await connectDB()
  const normalized = {
    product: input.product.trim(),
    days: input.days,
    quantity: input.quantity,
    type: input.type,
    username: input.username?.trim() || undefined,
    password: input.password?.trim() || undefined,
  }
  if (normalized.username && !/^[a-zA-Z0-9_]{4,32}$/.test(normalized.username)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Username phải dài 4–32 ký tự, chỉ gồm chữ không dấu, số và gạch dưới" })
  }
  if (normalized.password && !/^[a-zA-Z0-9_]{6,64}$/.test(normalized.password)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Password phải dài 6–64 ký tự, chỉ gồm chữ không dấu, số và gạch dưới" })
  }
  if (!/^[a-zA-Z0-9._:-]{12,100}$/.test(input.idempotencyKey)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Idempotency-Key không hợp lệ" })
  }
  const requestFingerprint = fingerprint(normalized)
  const existing = await ProxyOrder.findOne({ userId, idempotencyKey: input.idempotencyKey }).select("+requestFingerprint").lean() as any
  if (existing) {
    if (existing.requestFingerprint !== requestFingerprint) {
      throw new TRPCError({ code: "CONFLICT", message: "Idempotency-Key đã được sử dụng cho cấu hình Proxy khác" })
    }
    return serializePurchaseOrder(existing, true)
  }
  // Fail before reserving money / calling CloudNest when credential encryption is not configured.
  try {
    encryptValue("proxy-encryption-preflight")
  }
  catch {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Chưa cấu hình ENCRYPTION_KEY hợp lệ để bảo vệ thông tin đăng nhập Proxy." })
  }
  const quote = await buildProxyQuote(normalized)
  const product = await ProxyProduct.findOne({ code: quote.product }).lean() as any
  if (!product)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy sản phẩm Proxy" })
  let order: any
  try {
    order = await ProxyOrder.create({
      userId,
      orderNo: null,
      productCode: product.code,
      productName: product.name,
      productCategory: product.category,
      dedicated: Boolean(product.dedicated),
      days: input.days,
      quantity: input.quantity,
      fulfilled: 0,
      type: input.type,
      usernameRequested: normalized.username ?? null,
      totalPrice: quote.totalVnd,
      totalCost: quote.sourceTotalVnd,
      chargedAmount: 0,
      refundedAmount: 0,
      providerChargedVnd: null,
      providerRefundedVnd: 0,
      status: "processing",
      paymentStatus: "reservation_pending",
      idempotencyKey: input.idempotencyKey,
      providerIdempotencyKey: `vnhost-proxy-${new Types.ObjectId().toString()}`,
      requestFingerprint,
      providerMessage: null,
      balanceReservationStatus: "reserved",
    })
  }
  catch (error: any) {
    if (error?.code === 11000) {
      const raced = await ProxyOrder.findOne({ userId, idempotencyKey: input.idempotencyKey }).select("+requestFingerprint").lean() as any
      if (raced) {
        if (raced.requestFingerprint !== requestFingerprint)
          throw new TRPCError({ code: "CONFLICT", message: "Idempotency-Key đã được dùng cho cấu hình Proxy khác" })
        return serializePurchaseOrder(raced, true)
      }
    }
    throw error
  }
  const held = await reserveBalanceAtomic(userId, quote.totalVnd, String(order._id))
  if (!held) {
    await ProxyOrder.updateOne({ _id: order._id }, { $set: { status: "failed", paymentStatus: "released", balanceReservationStatus: "not_reserved" } })
    const wallet = await User.findById(userId).select("money reservedMoney").lean() as any
    const available = Math.max(0, Number(wallet?.money ?? 0) - Number(wallet?.reservedMoney ?? 0))
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Số dư khả dụng không đủ. Cần ${quote.totalVnd.toLocaleString("vi-VN")}đ, hiện có ${available.toLocaleString("vi-VN")}đ` })
  }
  await ProxyOrder.updateOne({ _id: order._id }, { $set: { paymentStatus: "reserved" } })
  let providerResult: {
    status: number
    payload: any
  }
  try {
    providerResult = await buyCloudNestProxy(normalized, order.providerIdempotencyKey)
  }
  catch (error) {
    const providerCode = String(error instanceof CloudNestProxyError ? (error.payload?.code ?? error.payload?.error ?? error.payload?.error_code ?? "") : "").toLowerCase()
    const definitiveRejection = error instanceof CloudNestProxyError && (error.phase === "auth" ||
      [400, 402, 403, 429].includes(error.status) ||
      (error.status === 503 && (error.payload?.refunded === true || providerCode === "proxy_unavailable")))
    if (definitiveRejection) {
      const message = error instanceof CloudNestProxyError && error.status === 402
        ? "Tài khoản CloudNest của VNHOST không đủ số dư để giao Proxy. VNHOST đã giải phóng khoản giữ ví của khách hàng."
        : error instanceof CloudNestProxyError && error.status === 429
          ? "CloudNest đang giới hạn thao tác Proxy. VNHOST đã giải phóng khoản giữ ví; vui lòng thử lại sau."
          : error instanceof Error ? error.message : "CloudNest từ chối yêu cầu mua Proxy"
      const released = await releaseOrderReservation(order, message)
      if (!released)
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể giải phóng số dư, đơn hàng đã được đưa vào đối soát" })
      throw new TRPCError({
        code: error.phase === "auth" || error.status === 503 ? "SERVICE_UNAVAILABLE" : error.status === 402 ? "PRECONDITION_FAILED" : error.status === 403 ? "FORBIDDEN" : error.status === 429 ? "TOO_MANY_REQUESTS" : "BAD_REQUEST",
        message,
      })
    }
    const alreadyCharged = error instanceof CloudNestProxyError && error.status === 409
    const providerOrderNo = error instanceof CloudNestProxyError
      ? String(error.payload?.order_no ?? error.payload?.data?.order_no ?? "") || null
      : null
    await ProxyOrder.updateOne({ _id: order._id }, {
      $set: {
        ...(providerOrderNo ? { orderNo: providerOrderNo } : {}),
        status: "reconciliation_required",
        paymentStatus: "reserved",
        providerMessage: alreadyCharged
          ? `CloudNest báo đơn đã được trừ tiền trước đó${providerOrderNo ? ` (mã ${providerOrderNo})` : ""}. VNHOST giữ khoản tiền để đối soát; tuyệt đối không gửi lại yêu cầu mua.`
          : "Không xác định được kết quả từ CloudNest. Số dư khách hàng vẫn đang được giữ; không gửi lại yêu cầu mua với key mới.",
      },
    })
    logger.error("CloudNest Proxy purchase result is unknown", { module: "proxy-commerce", orderId: String(order._id), error })
    return serializePurchaseOrder(await ProxyOrder.findById(order._id).lean(), false)
  }
  const payload = providerResult.payload || {}
  const state = String(payload.state || "").toLowerCase()
  const providerChargedVnd = payload.charged_vnd == null ? null : safeInt(payload.charged_vnd)
  const providerRefundedVnd = safeInt(payload.refunded_vnd)
  const orderNo = payload.order_no ? String(payload.order_no) : null
  const proxies = responseProxyList(payload)
  const fulfilled = Math.max(0, Math.min(input.quantity, safeInt(payload.fulfilled, proxies.length)))
  if (providerResult.status === 202 || state === "pending") {
    await ProxyOrder.updateOne({ _id: order._id }, {
      $set: {
        orderNo,
        fulfilled: proxies.length ? proxies.length : fulfilled,
        providerChargedVnd,
        providerRefundedVnd,
        status: "pending",
        paymentStatus: "reserved",
        providerMessage: payload.message || (providerChargedVnd === null
          ? "CloudNest chưa xác nhận đã trừ tiền. Số dư VNHOST đang được giữ để đối soát thủ công."
          : "CloudNest đã ghi nhận khoản trừ nhưng đang hoàn tất giao Proxy. Không gửi lại yêu cầu mua."),
        providerResponse: { order_no: orderNo, charged_vnd: providerChargedVnd, refunded_vnd: providerRefundedVnd, state, requested: payload.requested, fulfilled: payload.fulfilled, partial: payload.partial },
      },
    })
    return serializePurchaseOrder(await ProxyOrder.findById(order._id).lean(), false)
  }
  if (state !== "delivered" && !proxies.length) {
    const released = await releaseOrderReservation(order, "CloudNest không giao Proxy và đã xác nhận giao dịch thất bại.")
    if (!released)
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Đơn hàng cần đối soát số dư" })
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "CloudNest chưa giao được Proxy; số dư VNHOST đã được giải phóng" })
  }
  let savedCount = 0
  try {
    savedCount = await saveProviderProxies(order, proxies)
  }
  catch (error) {
    await ProxyOrder.updateOne({ _id: order._id }, {
      $set: {
        orderNo,
        providerChargedVnd,
        providerRefundedVnd,
        status: "reconciliation_required",
        paymentStatus: "reserved",
        providerMessage: "CloudNest đã trả dữ liệu Proxy nhưng VNHOST không thể lưu an toàn (có thể trùng Proxy ID). Số dư vẫn đang được giữ để đối soát.",
        providerResponse: { order_no: orderNo, charged_vnd: providerChargedVnd, refunded_vnd: providerRefundedVnd, state, requested: payload.requested, fulfilled: payload.fulfilled, partial: payload.partial },
      },
    })
    logger.error("CloudNest Proxy instances could not be saved safely", { module: "proxy-commerce", orderId: String(order._id), error })
    return serializePurchaseOrder(await ProxyOrder.findById(order._id).lean(), false)
  }
  if (savedCount === 0 || fulfilled !== savedCount) {
    await ProxyOrder.updateOne({ _id: order._id }, {
      $set: {
        orderNo,
        fulfilled: savedCount,
        providerChargedVnd,
        providerRefundedVnd,
        status: "reconciliation_required",
        paymentStatus: "reserved",
        providerMessage: "CloudNest báo giao Proxy nhưng dữ liệu trả về thiếu hoặc không đầy đủ. Số dư khách hàng đang được giữ để đối soát.",
        providerResponse: { order_no: orderNo, charged_vnd: providerChargedVnd, refunded_vnd: providerRefundedVnd, state, requested: payload.requested, fulfilled: payload.fulfilled, partial: payload.partial },
      },
    })
    return serializePurchaseOrder(await ProxyOrder.findById(order._id).lean(), false)
  }
  const customerCharge = Math.min(quote.totalVnd, Math.round(quote.totalVnd * (savedCount / input.quantity)))
  const settled = await settleBalanceReservationAtomic(userId, quote.totalVnd, customerCharge, String(order._id))
  if (!settled) {
    await ProxyOrder.updateOne({ _id: order._id }, {
      $set: {
        orderNo,
        fulfilled: savedCount,
        providerChargedVnd,
        providerRefundedVnd,
        status: "reconciliation_required",
        paymentStatus: "reserved",
        providerMessage: "Proxy đã được CloudNest tạo nhưng không thể chốt giữ tiền tại VNHOST. Cần đối soát thủ công.",
        providerResponse: { order_no: orderNo, charged_vnd: providerChargedVnd, refunded_vnd: providerRefundedVnd, state, requested: payload.requested, fulfilled: payload.fulfilled, partial: payload.partial },
      },
    })
    return serializePurchaseOrder(await ProxyOrder.findById(order._id).lean(), false)
  }
  if (!settled.idempotent && customerCharge > 0) {
    logBalanceChange({
      userId,
      moneyBefore: settled.moneyBefore,
      moneyAfter: settled.moneyAfter,
      moneyChange: -customerCharge,
      content: `Thanh toán mua ${savedCount} Proxy (${orderNo || String(order._id).slice(-8)})`,
      module: "proxy-commerce",
      orderId: String(order._id),
    })
  }
  const partial = savedCount < input.quantity || Boolean(payload.partial)
  await ProxyOrder.updateOne({ _id: order._id }, {
    $set: {
      orderNo,
      fulfilled: savedCount,
      chargedAmount: customerCharge,
      refundedAmount: quote.totalVnd - customerCharge,
      providerChargedVnd,
      providerRefundedVnd,
      status: partial ? "partial" : "delivered",
      paymentStatus: partial ? "partial" : "paid",
      balanceReservationStatus: "consumed",
      providerMessage: partial ? "CloudNest chỉ giao một phần; VNHOST chỉ thu tiền số Proxy thực nhận." : "Mua Proxy thành công.",
      providerResponse: { order_no: orderNo, charged_vnd: providerChargedVnd, refunded_vnd: providerRefundedVnd, state, requested: payload.requested, fulfilled: payload.fulfilled, partial: payload.partial },
    },
  })
  return serializePurchaseOrder(await ProxyOrder.findById(order._id).lean(), false)
}
function serializePurchaseOrder(order: any, idempotent: boolean) {
  if (!order)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn Proxy" })
  const status = order.status as ProxyOrderStatus
  return {
    id: String(order._id),
    orderNo: order.orderNo,
    productCode: order.productCode,
    productName: order.productName,
    days: Number(order.days),
    quantity: Number(order.quantity),
    fulfilled: Number(order.fulfilled),
    type: order.type,
    totalPrice: Number(order.totalPrice),
    chargedAmount: Number(order.chargedAmount),
    refundedAmount: Number(order.refundedAmount),
    status,
    paymentStatus: order.paymentStatus,
    idempotent,
    message: order.providerMessage || (status === "delivered" ? "Mua Proxy thành công." : "Đơn Proxy đang được xử lý."),
    createdAt: order.createdAt,
  }
}
export async function listMyProxyInstances(userId: Types.ObjectId | string, input: {
  page: number
  limit: number
  status?: string
  type?: ProxyType
  search?: string
}) {
  await connectDB()
  const filters: Record<string, any>[] = []
  const now = new Date()
  if (input.status === "expired") {
    filters.push({ $or: [{ status: "expired" }, { status: "active", expiresAt: { $lt: now } }] })
  }
  else if (input.status === "active") {
    filters.push({ status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }] })
  }
  else if (input.status) {
    filters.push({ status: input.status })
  }
  if (input.type)
    filters.push({ type: input.type })
  if (input.search?.trim()) {
    const pattern = new RegExp(input.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
    filters.push({ $or: [{ ip: pattern }, { username: pattern }, { providerProxyId: pattern }] })
  }
  const query: Record<string, any> = { userId, ...(filters.length ? { $and: filters } : {}) }
  const skip = (input.page - 1) * input.limit
  const [total, documents] = await Promise.all([
    ProxyInstance.countDocuments(query),
    ProxyInstance.find(query).select("+passwordEnc").sort({ createdAt: -1 }).skip(skip).limit(input.limit).lean() as any,
  ])
  return {
    items: documents.map((proxy: any) => {
      const password = decryptValue(proxy.passwordEnc) || ""
      return {
        id: String(proxy._id),
        providerProxyId: proxy.providerProxyId,
        ip: proxy.ip,
        port: proxy.port,
        type: proxy.type,
        username: proxy.username,
        password,
        connection: `${proxy.ip}:${proxy.port}:${proxy.username}:${password}`,
        status: proxy.expiresAt && proxy.expiresAt.getTime() < Date.now() ? "expired" : proxy.status,
        expiresAt: proxy.expiresAt,
        daysLeft: proxy.expiresAt
          ? Math.max(0, Math.ceil((new Date(proxy.expiresAt).getTime() - Date.now()) / 86400000))
          : Number(proxy.daysLeft || 0),
        dedicated: Boolean(proxy.dedicated),
        health: proxy.health,
        check: proxy.check,
      }
    }),
    total,
    page: input.page,
    limit: input.limit,
    totalPages: Math.max(1, Math.ceil(total / input.limit)),
  }
}
export async function listMyProxyOrders(userId: Types.ObjectId | string, page: number, limit: number) {
  await connectDB()
  const skip = (page - 1) * limit
  const [orders, total] = await Promise.all([
    ProxyOrder.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ProxyOrder.countDocuments({ userId }),
  ])
  return { items: orders.map((order: any) => serializePurchaseOrder(order, false)), total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) }
}
export async function syncProxyCatalog() {
  await connectDB()
  const response = await listCloudNestProxyProducts()
  const providerEnabled = response?.enabled !== false
  const products = Array.isArray(response?.products) ? response.products : []
  if (!providerEnabled) {
    await ProxyProduct.updateMany({}, { $set: { providerEnabled: false, syncedAt: new Date() } })
    return { enabled: false, synced: 0, message: "CloudNest đang tạm ngừng bán mới Proxy. Proxy đang có vẫn được quản lý bình thường." }
  }
  const now = new Date()
  for (const item of products) {
    const code = String(item?.code || "").trim()
    if (!code)
      continue
    const tiers = (Array.isArray(item.tiers) ? item.tiers : []).map((tier: any) => ({
      minDays: safeInt(tier.min_days),
      maxDays: safeInt(tier.max_days),
      pricePerDayVnd: safeInt(tier.price_per_day_vnd),
    })).filter((tier: any) => tier.minDays > 0 && tier.maxDays >= tier.minDays && tier.pricePerDayVnd >= 0)
    await ProxyProduct.updateOne({ code }, {
      $set: {
        providerProductId: String(item.id || code),
        code,
        name: String(item.name || code),
        category: String(item.category || "other"),
        dedicated: Boolean(item.dedicated),
        minDays: safeInt(item.min_days, 1),
        maxDays: safeInt(item.max_days, 365),
        maxQuantity: safeInt(item.max_quantity, 1),
        typeChangeFeeVnd: safeInt(item.type_change_fee_vnd),
        tiers,
        providerEnabled: true,
        syncedAt: now,
      },
      $setOnInsert: { markupPercent: 0, markupFixedPerDayVnd: 0, visible: true },
    }, { upsert: true })
  }
  const receivedCodes = products.map((item: any) => String(item?.code || "").trim()).filter(Boolean)
  await ProxyProduct.updateMany({ code: { $nin: receivedCodes } }, { $set: { providerEnabled: false, syncedAt: now } })
  return { enabled: true, synced: receivedCodes.length, message: `Đã đồng bộ ${receivedCodes.length} sản phẩm Proxy từ CloudNest.` }
}
export async function listAdminProxyProducts() {
  await connectDB()
  const products = await ProxyProduct.find({}).sort({ category: 1, name: 1 }).lean() as any[]
  return products.map(serializeProduct)
}
export async function updateProxyProductPricing(input: {
  id: string
  markupPercent: number
  markupFixedPerDayVnd: number
  typeChangeSellFeeVnd: number
  visible: boolean
}) {
  await connectDB()
  const product = await ProxyProduct.findById(input.id).select("typeChangeFeeVnd").lean() as any
  if (!product)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy sản phẩm Proxy" })
  // Never persist a retail protocol-change price below the latest synchronized
  // CloudNest fee. The quote path independently enforces the same floor.
  const safeTypeChangeSellFeeVnd = Math.max(safeInt(product.typeChangeFeeVnd), safeInt(input.typeChangeSellFeeVnd))
  const updated = await ProxyProduct.findByIdAndUpdate(input.id, {
    $set: {
      markupPercent: input.markupPercent,
      markupFixedPerDayVnd: input.markupFixedPerDayVnd,
      typeChangeSellFeeVnd: safeTypeChangeSellFeeVnd,
      visible: input.visible,
    },
  }, { new: true }).lean() as any
  if (!updated)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy sản phẩm Proxy" })
  return serializeProduct(updated)
}
export async function listAdminProxyOrders(input: {
  page: number
  limit: number
  status?: string
}) {
  await connectDB()
  const query: Record<string, any> = input.status ? { status: input.status } : {}
  const skip = (input.page - 1) * input.limit
  const [items, total] = await Promise.all([
    ProxyOrder.find(query).populate("userId", "username email").sort({ createdAt: -1 }).skip(skip).limit(input.limit).lean(),
    ProxyOrder.countDocuments(query),
  ])
  return {
    items: items.map((order: any) => ({
      id: String(order._id),
      orderNo: order.orderNo,
      user: order.userId ? { id: String(order.userId._id), username: order.userId.username, email: order.userId.email } : null,
      productName: order.productName,
      productCode: order.productCode,
      days: order.days,
      quantity: order.quantity,
      fulfilled: order.fulfilled,
      totalPrice: order.totalPrice,
      totalCost: order.totalCost,
      chargedAmount: order.chargedAmount,
      status: order.status,
      paymentStatus: order.paymentStatus,
      providerChargedVnd: order.providerChargedVnd,
      providerRefundedVnd: order.providerRefundedVnd,
      providerMessage: order.providerMessage,
      createdAt: order.createdAt,
    })),
    total,
    page: input.page,
    limit: input.limit,
    totalPages: Math.max(1, Math.ceil(total / input.limit)),
  }
}
export async function reconcileProxyOrderByAdmin(input: {
  orderId: string
  outcome: "delivered" | "failed"
  evidence: string
}) {
  await connectDB()
  const order = await ProxyOrder.findById(input.orderId).lean() as any
  if (!order)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn Proxy" })
  if (!["pending", "reconciliation_required"].includes(order.status)) {
    throw new TRPCError({ code: "CONFLICT", message: "Đơn này không ở trạng thái cần đối soát" })
  }
  if (input.outcome === "failed") {
    const released = await releaseBalanceReservationAtomic(order.userId, order.totalPrice, String(order._id))
    if (!released)
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể giải phóng khoản giữ ví; kiểm tra sổ ví trước khi xử lý lại" })
    await ProxyOrder.updateOne({ _id: order._id }, { $set: { status: "failed", paymentStatus: "released", balanceReservationStatus: "released", providerMessage: `Admin xác nhận thất bại: ${input.evidence}` } })
    return { status: "failed" as const }
  }
  throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chưa hỗ trợ chốt delivered thủ công vì cần có danh sách proxy và thông tin xác thực từ CloudNest. Hãy đồng bộ bằng API trước." })
}

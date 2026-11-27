import { createHash } from "node:crypto"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { RateLimiterMemory } from "rate-limiter-flexible"
import { ProxyInstance, ProxyOperation, ProxyProduct, type ProxyOperationAction } from "@/models/proxy.model"
import { User } from "@/models/user.model"
import { connectDB } from "@/lib/db"
import { decryptValue, encryptValue } from "@/lib/encryption"
import { logger } from "@/lib/logger"
import { changeCloudNestProxyType, checkCloudNestProxy, getCloudNestProxy, renewCloudNestProxy, updateCloudNestProxyCredentials, CloudNestProxyError, } from "@/services/providers/proxy.client"
import { logBalanceChange, releaseBalanceReservationAtomic, reserveBalanceAtomic, settleBalanceReservationAtomic, } from "@/services/balance.service"
export type ProxyType = "http" | "socks5"
// CloudNest limits proxy checks to 20 calls per minute per API account.
// This in-process guard is an additional safety layer on top of per-user tRPC limits.
const cloudNestProxyCheckLimiter = new RateLimiterMemory({ points: 20, duration: 60, keyPrefix: "cloudnest-proxy-check" })
const STALE_OPERATION_MS = 10 * 60 * 1000
function safeInt(value: unknown, fallback = 0) {
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback
}
function nullableSafeInt(value: unknown): number | null {
  const number = Number(value)
  return value !== null && value !== undefined && Number.isSafeInteger(number) && number >= 0 ? number : null
}
function parseProviderDate(value: unknown): Date | null {
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? null : value
  if (typeof value !== "string" || !value.trim())
    return null
  const raw = value.trim().replace(" ", "T")
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : `${raw}+07:00`
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}
function fingerprint(action: ProxyOperationAction, value: Record<string, unknown>) {
  return createHash("sha256").update(JSON.stringify({ action, value })).digest("hex")
}
function saleRate(product: any, sourceRate: number) {
  return Math.ceil(sourceRate * (1 + Number(product.markupPercent || 0) / 100) + Number(product.markupFixedPerDayVnd || 0))
}
function operationKeyValid(value: string) {
  return /^[a-zA-Z0-9._:-]{12,100}$/.test(value)
}
function responseData(payload: any) {
  return payload?.data?.proxy ?? payload?.proxy ?? payload?.data ?? payload ?? {}
}
function serializeOperation(operation: any, idempotent = false) {
  return {
    id: String(operation._id),
    instanceId: String(operation.instanceId),
    action: operation.action,
    status: operation.status,
    paymentStatus: operation.paymentStatus,
    reservedAmount: Number(operation.reservedAmount || 0),
    chargedAmount: Number(operation.chargedAmount || 0),
    message: operation.providerMessage || "Thao tác Proxy đã được tiếp nhận.",
    warning: operation.providerWarning || null,
    result: operation.resultValue || null,
    idempotent,
    createdAt: operation.createdAt,
    updatedAt: operation.updatedAt,
  }
}
function serializeProxyInstance(proxy: any) {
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
    status: proxy.expiresAt && new Date(proxy.expiresAt).getTime() < Date.now() ? "expired" : proxy.status,
    expiresAt: proxy.expiresAt,
    daysLeft: proxy.expiresAt
      ? Math.max(0, Math.ceil((new Date(proxy.expiresAt).getTime() - Date.now()) / 86400000))
      : Number(proxy.daysLeft || 0),
    dedicated: Boolean(proxy.dedicated),
    health: proxy.health || "unknown",
    check: proxy.check || null,
    providerProductCode: proxy.providerProductCode,
  }
}
async function getOwnedProxy(userId: Types.ObjectId | string, proxyId: string) {
  if (!Types.ObjectId.isValid(proxyId))
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy Proxy" })
  const proxy = await ProxyInstance.findOne({ _id: proxyId, userId }).select("+passwordEnc").lean() as any
  if (!proxy)
    throw new TRPCError({ code: "NOT_FOUND", message: "Proxy không tồn tại hoặc không thuộc tài khoản của bạn" })
  return proxy
}
async function getProductForProxy(proxy: any) {
  const product = await ProxyProduct.findOne({ code: proxy.providerProductCode }).lean() as any
  if (!product)
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không tìm thấy bảng giá sản phẩm của Proxy này. Vui lòng liên hệ hỗ trợ." })
  return product
}
function tierForDays(product: any, days: number) {
  if (!Number.isSafeInteger(days) || days < Number(product.minDays) || days > Number(product.maxDays)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Số ngày gia hạn phải từ ${product.minDays} đến ${product.maxDays} ngày` })
  }
  const tier = (product.tiers || []).find((item: any) => days >= Number(item.minDays) && days <= Number(item.maxDays))
  if (!tier)
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Sản phẩm chưa cấu hình giá cho thời hạn này" })
  return tier
}
export async function quoteProxyRenewal(userId: Types.ObjectId | string, input: {
  proxyId: string
  days: number
}) {
  await connectDB()
  const proxy = await getOwnedProxy(userId, input.proxyId)
  if (proxy.status === "deleted")
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Proxy đã bị xóa, không thể gia hạn" })
  const product = await getProductForProxy(proxy)
  const tier = tierForDays(product, input.days)
  const pricePerDayVnd = saleRate(product, safeInt(tier.pricePerDayVnd))
  return {
    proxyId: String(proxy._id),
    ip: proxy.ip,
    days: input.days,
    pricePerDayVnd,
    totalVnd: pricePerDayVnd * input.days,
    expiresAt: proxy.expiresAt,
  }
}
export async function quoteProxyTypeChange(userId: Types.ObjectId | string, input: {
  proxyId: string
  type: ProxyType
}) {
  await connectDB()
  const proxy = await getOwnedProxy(userId, input.proxyId)
  if (proxy.status !== "active" || (proxy.expiresAt && new Date(proxy.expiresAt).getTime() < Date.now())) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chỉ có thể đổi giao thức Proxy đang hoạt động" })
  }
  if (proxy.type === input.type)
    throw new TRPCError({ code: "CONFLICT", message: `Proxy hiện đã sử dụng ${input.type.toUpperCase()}` })
  const product = await getProductForProxy(proxy)
  // CloudNest charges a one-time provider fee. Use the explicit VNHOST retail
  // price configured by admin, but always floor it at the latest provider cost
  // so a stale/incorrect retail value can never make this operation sell at a loss.
  const providerFeeVnd = safeInt(product.typeChangeFeeVnd)
  const configuredSellFeeVnd = safeInt(product.typeChangeSellFeeVnd)
  const totalVnd = Math.max(providerFeeVnd, configuredSellFeeVnd)
  return {
    proxyId: String(proxy._id),
    currentType: proxy.type,
    type: input.type,
    totalVnd,
    // This quote is used only by the authenticated customer UI; provider cost
    // and configured retail price are intentionally not exposed.
  }
}
async function unlockProxyOperation(userId: Types.ObjectId | string, instanceId: Types.ObjectId | string, operationId: Types.ObjectId | string) {
  await ProxyInstance.updateOne({ _id: instanceId, userId, lifecycleLockOperationId: operationId }, { $unset: { lifecycleLockOperationId: 1, lifecycleLockUpdatedAt: 1 } })
}
async function clearTerminalProxyLock(userId: Types.ObjectId | string, instanceId: Types.ObjectId | string) {
  const proxy = await ProxyInstance.findOne({ _id: instanceId, userId })
    .select("lifecycleLockOperationId lifecycleLockUpdatedAt").lean() as any
  const lockId = proxy?.lifecycleLockOperationId
  if (!lockId)
    return
  const operation = await ProxyOperation.findById(lockId).select("status").lean() as any
  const orphanLockIsStale = !operation
    && proxy.lifecycleLockUpdatedAt
    && Date.now() - new Date(proxy.lifecycleLockUpdatedAt).getTime() >= STALE_OPERATION_MS
  // A fresh lock without an operation document can be the tiny interval between
  // lock acquisition and operation creation. Never clear that lock prematurely.
  if ((operation && ["completed", "failed"].includes(operation.status)) || orphanLockIsStale) {
    await ProxyInstance.updateOne({ _id: instanceId, userId, lifecycleLockOperationId: lockId }, { $unset: { lifecycleLockOperationId: 1, lifecycleLockUpdatedAt: 1 } })
  }
}
async function createOperation(input: {
  userId: Types.ObjectId | string
  proxy: any
  action: ProxyOperationAction
  idempotencyKey: string
  requestValue: Record<string, unknown>
  amount: number
  paymentRequired: boolean
  providerIdempotencyKey?: string
}) {
  if (!operationKeyValid(input.idempotencyKey)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã thao tác không hợp lệ" })
  }
  const requestFingerprint = fingerprint(input.action, { ...input.requestValue, proxyId: String(input.proxy._id) })
  const existing = await ProxyOperation.findOne({
    userId: input.userId,
    action: input.action,
    idempotencyKey: input.idempotencyKey,
  }).select("+requestFingerprint").lean() as any
  if (existing) {
    if (existing.requestFingerprint !== requestFingerprint) {
      throw new TRPCError({ code: "CONFLICT", message: "Mã thao tác đã được sử dụng cho yêu cầu Proxy khác" })
    }
    return { operation: existing, created: false }
  }
  const active = await ProxyOperation.findOne({
    instanceId: input.proxy._id,
    status: { $in: ["processing", "pending", "reconciliation_required"] },
  }).lean()
  if (active) {
    throw new TRPCError({ code: "CONFLICT", message: "Proxy đang có thao tác chưa đối soát. Vui lòng tải lại trạng thái hoặc liên hệ hỗ trợ trước khi thao tác tiếp." })
  }
  // Lock the Proxy atomically so two different lifecycle requests cannot both
  // pass the active-operation check and charge the customer twice.
  await clearTerminalProxyLock(input.userId, input.proxy._id)
  const operationId = new Types.ObjectId()
  const locked = await ProxyInstance.findOneAndUpdate({
    _id: input.proxy._id,
    userId: input.userId,
    $or: [{ lifecycleLockOperationId: null }, { lifecycleLockOperationId: { $exists: false } }],
  }, { $set: { lifecycleLockOperationId: operationId, lifecycleLockUpdatedAt: new Date() } }, { new: true, projection: { _id: 1 } })
  if (!locked) {
    const raced = await ProxyOperation.findOne({
      userId: input.userId,
      action: input.action,
      idempotencyKey: input.idempotencyKey,
    }).select("+requestFingerprint").lean() as any
    if (raced && raced.requestFingerprint === requestFingerprint)
      return { operation: raced, created: false }
    throw new TRPCError({ code: "CONFLICT", message: "Proxy đang được xử lý ở một thao tác khác. Vui lòng tải lại trước khi tiếp tục." })
  }
  try {
    const operation = await ProxyOperation.create({
      _id: operationId,
      userId: input.userId,
      instanceId: input.proxy._id,
      providerProxyId: input.proxy.providerProxyId,
      action: input.action,
      status: "processing",
      paymentStatus: input.paymentRequired ? "reservation_pending" : "not_required",
      idempotencyKey: input.idempotencyKey,
      providerIdempotencyKey: input.providerIdempotencyKey || null,
      requestFingerprint,
      reservedAmount: input.amount,
      chargedAmount: 0,
      providerChargedVnd: null,
      previousValue: {
        type: input.proxy.type,
        expiresAt: input.proxy.expiresAt ? new Date(input.proxy.expiresAt).toISOString() : null,
        username: input.proxy.username,
      },
      requestedValue: input.requestValue,
      resultValue: null,
      providerMessage: null,
      providerWarning: null,
    })
    return { operation: operation.toObject(), created: true }
  }
  catch (error: any) {
    await unlockProxyOperation(input.userId, input.proxy._id, operationId)
    if (error?.code === 11000) {
      const raced = await ProxyOperation.findOne({
        userId: input.userId,
        action: input.action,
        idempotencyKey: input.idempotencyKey,
      }).select("+requestFingerprint").lean() as any
      if (raced) {
        if (raced.requestFingerprint !== requestFingerprint)
          throw new TRPCError({ code: "CONFLICT", message: "Mã thao tác đã được sử dụng cho yêu cầu Proxy khác" })
        return { operation: raced, created: false }
      }
    }
    throw error
  }
}
async function releaseOperation(operation: any, message: string) {
  const released = await releaseBalanceReservationAtomic(operation.userId, operation.reservedAmount, String(operation._id))
  if (!released) {
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: { status: "reconciliation_required", paymentStatus: "reserved", providerMessage: `${message} Khoản giữ ví chưa giải phóng được; cần đối soát.` },
    })
    return false
  }
  await ProxyOperation.updateOne({ _id: operation._id }, {
    $set: { status: "failed", paymentStatus: "released", providerMessage: message },
  })
  await unlockProxyOperation(operation.userId, operation.instanceId, operation._id)
  return true
}
async function settleOperation(operation: any, message: string) {
  const settled = await settleBalanceReservationAtomic(operation.userId, operation.reservedAmount, operation.reservedAmount, String(operation._id))
  if (!settled) {
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: { status: "reconciliation_required", paymentStatus: "reserved", providerMessage: `${message} Không thể chốt khoản giữ ví tại VNHOST, cần đối soát.` },
    })
    return false
  }
  if (!settled.idempotent && operation.reservedAmount > 0) {
    logBalanceChange({
      userId: operation.userId,
      moneyBefore: settled.moneyBefore,
      moneyAfter: settled.moneyAfter,
      moneyChange: -operation.reservedAmount,
      content: message,
      module: "proxy-lifecycle",
      orderId: String(operation._id),
    })
  }
  await ProxyOperation.updateOne({ _id: operation._id }, {
    $set: { paymentStatus: "paid", chargedAmount: operation.reservedAmount },
  })
  return true
}
function providerErrorCode(error: unknown) {
  if (!(error instanceof CloudNestProxyError))
    return ""
  const payload = error.payload || {}
  return String(payload.code ?? payload.error_code ?? (typeof payload.error === "string" ? payload.error : "")).toLowerCase()
}
function isDefinitiveFailure(error: unknown, action: ProxyOperationAction) {
  if (!(error instanceof CloudNestProxyError))
    return false
  if (error.phase === "auth")
    return true
  if ([400, 401, 402, 403, 404, 419, 429].includes(error.status))
    return true
  const code = providerErrorCode(error)
  if (error.status === 409 && action === "change_type" && code === "proxy_state_invalid")
    return true
  if (error.status === 503 && error.payload?.refunded === true)
    return true
  return false
}
function providerErrorToTrpc(error: unknown) {
  if (!(error instanceof CloudNestProxyError)) {
    return new TRPCError({ code: "BAD_GATEWAY", message: error instanceof Error ? error.message : "Chưa xác định được kết quả thao tác Proxy" })
  }
  const code = error.phase === "auth" || error.status === 503
    ? "SERVICE_UNAVAILABLE"
    : error.status === 402
      ? "PRECONDITION_FAILED"
      : error.status === 403
        ? "FORBIDDEN"
        : error.status === 404
          ? "NOT_FOUND"
          : error.status === 429
            ? "TOO_MANY_REQUESTS"
            : error.status === 409
              ? "CONFLICT"
              : "BAD_REQUEST"
  const message = error.status === 402
    ? "Tài khoản CloudNest của VNHOST không đủ số dư để thực hiện thao tác Proxy. Vui lòng liên hệ hỗ trợ."
    : error.status === 429
      ? "CloudNest đang giới hạn số thao tác Proxy. Vui lòng đợi một phút rồi thử lại."
      : error.status === 503
        ? "CloudNest hiện chưa thể xử lý thao tác Proxy. Vui lòng thử lại sau khi trạng thái đã được đối soát."
        : error.message
  return new TRPCError({ code, message })
}
async function syncInstanceFromProvider(userId: Types.ObjectId | string, proxy: any, payload: any) {
  const remote = responseData(payload)
  const updates: Record<string, unknown> = {}
  if (typeof remote.ip === "string" && remote.ip)
    updates.ip = remote.ip
  if (Number.isInteger(Number(remote.port)) && Number(remote.port) > 0)
    updates.port = Number(remote.port)
  if (remote.type === "http" || remote.type === "socks5")
    updates.type = remote.type
  if (typeof remote.username === "string" && remote.username)
    updates.username = remote.username
  if (typeof remote.password === "string" && remote.password)
    updates.passwordEnc = encryptValue(remote.password)
  if (typeof remote.status === "string")
    updates.status = remote.status
  if (remote.expires_at !== undefined) {
    const expiresAt = parseProviderDate(remote.expires_at)
    if (expiresAt)
      updates.expiresAt = expiresAt
  }
  if (remote.days_left !== undefined)
    updates.daysLeft = safeInt(remote.days_left)
  if (typeof remote.dedicated === "boolean")
    updates.dedicated = remote.dedicated
  if (remote.health === "healthy" || remote.health === "unhealthy" || remote.health === "unknown") {
    updates.health = remote.health
    if (remote.health === "healthy")
      updates.healthFailureCount = 0
    else if (remote.health === "unhealthy")
      updates.healthFailureCount = Math.max(2, Number(proxy.healthFailureCount || 0))
  }
  if (remote.check && typeof remote.check === "object")
    updates.check = remote.check
  if (Object.keys(updates).length) {
    await ProxyInstance.updateOne({ _id: proxy._id, userId }, { $set: updates })
  }
  const refreshed = await ProxyInstance.findOne({ _id: proxy._id, userId }).select("+passwordEnc").lean() as any
  return refreshed || proxy
}
function operationIsReflected(operation: any, proxy: any) {
  const requested = operation.requestedValue || {}
  if (operation.action === "renew") {
    const previous = parseProviderDate(operation.previousValue?.expiresAt)
    const current = parseProviderDate(proxy.expiresAt)
    return Boolean(current && (!previous || current.getTime() > previous.getTime()))
  }
  if (operation.action === "change_type")
    return proxy.type === requested.type
  if (operation.action === "change_credentials") {
    const usernameMatches = !requested.username
      || proxy.username === requested.username
      || new RegExp(`^${String(requested.username).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_\\d+$`).test(String(proxy.username || ""))
    const passwordMatches = !requested.passwordHash
      || createHash("sha256").update(decryptValue(proxy.passwordEnc) || "").digest("hex") === requested.passwordHash
    return usernameMatches && passwordMatches
  }
  return false
}
async function reconcileVisiblePendingOperations(proxy: any) {
  const operations = await ProxyOperation.find({
    instanceId: proxy._id,
    status: { $in: ["processing", "pending", "reconciliation_required"] },
  }).lean() as any[]
  for (const operation of operations) {
    if (operationIsReflected(operation, proxy)) {
      // A visible provider-side change without a confirmed provider debit is not
      // enough to settle the customer wallet automatically.
      if (operation.paymentStatus === "reserved" && operation.providerChargedVnd == null) {
        await ProxyOperation.updateOne({ _id: operation._id, status: operation.status }, {
          $set: {
            status: "reconciliation_required",
            providerMessage: "CloudNest đã phản ánh thay đổi trên Proxy nhưng chưa xác nhận khoản trừ ví. VNHOST giữ tiền để đối soát thủ công.",
          },
        })
        continue
      }
      if (operation.paymentStatus === "reservation_pending") {
        await ProxyOperation.updateOne({ _id: operation._id, status: operation.status }, {
          $set: {
            status: "reconciliation_required",
            providerMessage: "CloudNest đang phản ánh thay đổi nhưng VNHOST chưa xác nhận đã giữ tiền. Cần đối soát trước khi hoàn tất.",
          },
        })
        continue
      }
      const completed = await ProxyOperation.updateOne({ _id: operation._id, status: operation.status }, {
        $set: { status: "completed", providerMessage: "Đã đồng bộ trạng thái thao tác từ CloudNest.", resultValue: operation.action === "renew" ? { expiresAt: proxy.expiresAt } : operation.action === "change_type" ? { type: proxy.type } : { username: proxy.username } },
      })
      if (completed.modifiedCount)
        await unlockProxyOperation(operation.userId, operation.instanceId, operation._id)
      continue
    }
    const lastUpdate = new Date(operation.updatedAt || operation.createdAt).getTime()
    if (operation.status === "processing" && Number.isFinite(lastUpdate) && Date.now() - lastUpdate >= STALE_OPERATION_MS) {
      await ProxyOperation.updateOne({ _id: operation._id, status: "processing" }, {
        $set: {
          status: "reconciliation_required",
          providerMessage: "Thao tác đã treo quá thời gian chờ và chưa thấy thay đổi tương ứng trên CloudNest. Không gửi lại yêu cầu; admin cần đối soát trước khi giải phóng hoặc chốt tiền.",
        },
      })
    }
  }
}
async function runPaidOperation(input: {
  userId: Types.ObjectId | string
  proxy: any
  action: "renew" | "change_type"
  idempotencyKey: string
  requestValue: Record<string, unknown>
  amount: number
  request: (providerIdempotencyKey: string) => Promise<{
    status: number
    payload: any
  }>
}) {
  const providerIdempotencyKey = `vnhost-proxy-${new Types.ObjectId().toString()}`
  const { operation, created } = await createOperation({
    userId: input.userId,
    proxy: input.proxy,
    action: input.action,
    idempotencyKey: input.idempotencyKey,
    requestValue: input.requestValue,
    amount: input.amount,
    paymentRequired: true,
    providerIdempotencyKey,
  })
  if (!created)
    return serializeOperation(operation, true)
  const held = await reserveBalanceAtomic(input.userId, input.amount, String(operation._id))
  if (!held) {
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: { status: "failed", paymentStatus: "released", providerMessage: "Số dư khả dụng không đủ để thực hiện thao tác Proxy." },
    })
    await unlockProxyOperation(input.userId, input.proxy._id, operation._id)
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Số dư khả dụng không đủ để thực hiện thao tác Proxy." })
  }
  await ProxyOperation.updateOne({ _id: operation._id }, { $set: { paymentStatus: "reserved" } })
  let result: {
    status: number
    payload: any
  }
  try {
    result = await input.request(providerIdempotencyKey)
  }
  catch (error) {
    if (isDefinitiveFailure(error, input.action)) {
      const released = await releaseOperation(operation, error instanceof Error ? error.message : "CloudNest từ chối thao tác Proxy")
      if (!released)
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể giải phóng khoản giữ ví; thao tác đã được đưa vào đối soát." })
      throw providerErrorToTrpc(error)
    }
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: {
        status: "reconciliation_required",
        paymentStatus: "reserved",
        providerMessage: "Chưa xác định được kết quả từ CloudNest. VNHOST đang giữ tiền; không gửi lại thao tác này.",
      },
    })
    logger.error("CloudNest Proxy lifecycle result unknown", { module: "proxy-lifecycle", operationId: String(operation._id), action: input.action, error })
    return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
  }
  const payload = result.payload || {}
  const remote = responseData(payload)
  const state = String(remote.state ?? payload.state ?? "").toLowerCase()
  const providerChargedRaw = remote.charged_vnd ?? payload.charged_vnd
  const providerChargedVnd = nullableSafeInt(providerChargedRaw)
  const pending = result.status === 202 || state === "pending"
  if (pending) {
    if (providerChargedVnd !== null) {
      await ProxyOperation.updateOne({ _id: operation._id }, { $set: { providerChargedVnd } })
      const settled = await settleOperation(operation, `Thanh toán thao tác ${input.action === "renew" ? "gia hạn" : "đổi giao thức"} Proxy ${input.proxy.ip}:${input.proxy.port}`)
      if (!settled)
        return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
    }
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: {
        status: "pending",
        providerChargedVnd,
        paymentStatus: providerChargedVnd === null ? "reserved" : "paid",
        providerMessage: providerChargedVnd === null
          ? "CloudNest trả pending nhưng chưa xác nhận đã trừ tiền. Không gửi lại; VNHOST đang giữ tiền để đối soát."
          : "CloudNest đã xác nhận khoản trừ. VNHOST đã thu tiền; đang chờ đồng bộ trạng thái Proxy.",
        providerResponse: { state, charged_vnd: providerChargedVnd, message: remote.message ?? payload.message },
      },
    })
    try {
      const detail = await getCloudNestProxy(input.proxy.providerProxyId)
      const fresh = await syncInstanceFromProvider(input.userId, input.proxy, detail)
      await reconcileVisiblePendingOperations(fresh)
    }
    catch (error) {
      logger.warn("CloudNest Proxy detail refresh after pending operation failed", { module: "proxy-lifecycle", operationId: String(operation._id), error })
    }
    return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
  }
  const expectedState = input.action === "renew" ? "renewed" : "changed"
  if (state !== expectedState) {
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: {
        status: "reconciliation_required",
        paymentStatus: "reserved",
        providerChargedVnd,
        providerMessage: `CloudNest trả HTTP ${result.status} nhưng trạng thái không khớp hợp đồng (${state || "trống"}). VNHOST giữ tiền và không gửi lại yêu cầu.`,
        providerResponse: { state, charged_vnd: providerChargedVnd },
      },
    })
    return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
  }
  if (input.action === "renew") {
    const expiresAt = parseProviderDate(remote.expires_at ?? payload.expires_at)
    if (!expiresAt) {
      await ProxyOperation.updateOne({ _id: operation._id }, {
        $set: {
          status: "reconciliation_required",
          paymentStatus: "reserved",
          providerChargedVnd,
          providerMessage: "CloudNest xác nhận gia hạn nhưng không trả ngày hết hạn hợp lệ. VNHOST giữ tiền để đối soát và không gửi lại yêu cầu.",
        },
      })
      return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
    }
    await ProxyInstance.updateOne({ _id: input.proxy._id, userId: input.userId }, {
      $set: {
        expiresAt,
        ...(remote.days_left !== undefined ? { daysLeft: safeInt(remote.days_left) } : {}),
        status: "active",
      },
    })
  }
  else if (remote.type === input.requestValue.type) {
    await ProxyInstance.updateOne({ _id: input.proxy._id, userId: input.userId }, { $set: { type: remote.type } })
  }
  else {
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: {
        status: "reconciliation_required",
        paymentStatus: "reserved",
        providerChargedVnd,
        providerMessage: "CloudNest báo đổi giao thức nhưng response không xác nhận giao thức đích. VNHOST giữ tiền để đối soát và không gửi lại yêu cầu.",
      },
    })
    return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
  }
  const settled = await settleOperation(operation, `Thanh toán thao tác ${input.action === "renew" ? "gia hạn" : "đổi giao thức"} Proxy ${input.proxy.ip}:${input.proxy.port}`)
  if (!settled)
    return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
  const resultValue = input.action === "renew"
    ? { expiresAt: parseProviderDate(remote.expires_at ?? payload.expires_at), daysLeft: safeInt(remote.days_left) }
    : { type: remote.type === "http" || remote.type === "socks5" ? remote.type : input.requestValue.type }
  await ProxyOperation.updateOne({ _id: operation._id }, {
    $set: {
      status: "completed",
      paymentStatus: "paid",
      providerChargedVnd,
      resultValue,
      providerMessage: input.action === "renew" ? "Gia hạn Proxy thành công." : "Đổi giao thức Proxy thành công.",
    },
  })
  await unlockProxyOperation(input.userId, input.proxy._id, operation._id)
  return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
}
export async function renewProxyForUser(userId: Types.ObjectId | string, input: {
  proxyId: string
  days: number
  idempotencyKey: string
}) {
  await connectDB()
  const proxy = await getOwnedProxy(userId, input.proxyId)
  if (proxy.status === "deleted")
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Proxy đã bị xóa, không thể gia hạn" })
  const quote = await quoteProxyRenewal(userId, { proxyId: input.proxyId, days: input.days })
  return runPaidOperation({
    userId,
    proxy,
    action: "renew",
    idempotencyKey: input.idempotencyKey,
    requestValue: { days: input.days },
    amount: quote.totalVnd,
    request: (key) => renewCloudNestProxy(proxy.providerProxyId, input.days, key),
  })
}
export async function changeProxyTypeForUser(userId: Types.ObjectId | string, input: {
  proxyId: string
  type: ProxyType
  quotedTotalVnd: number
  idempotencyKey: string
}) {
  await connectDB()
  const proxy = await getOwnedProxy(userId, input.proxyId)
  const quote = await quoteProxyTypeChange(userId, { proxyId: input.proxyId, type: input.type })
  if (quote.totalVnd !== input.quotedTotalVnd) {
    throw new TRPCError({ code: "CONFLICT", message: "Giá đổi giao thức vừa thay đổi. Vui lòng tải lại báo giá trước khi xác nhận thanh toán." })
  }
  return runPaidOperation({
    userId,
    proxy,
    action: "change_type",
    idempotencyKey: input.idempotencyKey,
    requestValue: { type: input.type },
    amount: quote.totalVnd,
    request: (key) => changeCloudNestProxyType(proxy.providerProxyId, input.type, key),
  })
}
export async function changeProxyCredentialsForUser(userId: Types.ObjectId | string, input: {
  proxyId: string
  username?: string
  password?: string
  idempotencyKey: string
}) {
  await connectDB()
  const proxy = await getOwnedProxy(userId, input.proxyId)
  if (proxy.status === "deleted")
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Proxy đã bị xóa, không thể đổi thông tin đăng nhập" })
  const username = input.username?.trim() || undefined
  const password = input.password?.trim() || undefined
  if (!username && !password)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Bạn cần nhập username hoặc password mới" })
  if (username && !/^[a-zA-Z0-9_]{4,32}$/.test(username))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Username phải dài 4–32 ký tự, chỉ gồm chữ không dấu, số và gạch dưới" })
  if (password && !/^[a-zA-Z0-9_]{6,64}$/.test(password))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Password phải dài 6–64 ký tự, chỉ gồm chữ không dấu, số và gạch dưới" })
  const requestValue = {
    ...(username ? { username } : {}),
    ...(password ? { passwordHash: createHash("sha256").update(password).digest("hex") } : {}),
  }
  const { operation, created } = await createOperation({
    userId,
    proxy,
    action: "change_credentials",
    idempotencyKey: input.idempotencyKey,
    requestValue,
    amount: 0,
    paymentRequired: false,
  })
  if (!created)
    return serializeOperation(operation, true)
  try {
    const result = await updateCloudNestProxyCredentials(proxy.providerProxyId, { username, password })
    const remote = responseData(result.payload)
    const savedUsername = typeof remote.username === "string" && remote.username ? remote.username : null
    const savedPassword = typeof remote.password === "string" && remote.password ? remote.password : null
    if (savedUsername || savedPassword) {
      await ProxyInstance.updateOne({ _id: proxy._id, userId }, {
        $set: {
          ...(savedUsername ? { username: savedUsername } : {}),
          ...(savedPassword ? { passwordEnc: encryptValue(savedPassword) } : {}),
        },
      })
    }
    if (!savedUsername && !savedPassword) {
      // Response not sufficient to prove what credentials CloudNest saved.
      await ProxyOperation.updateOne({ _id: operation._id }, {
        $set: { status: "reconciliation_required", providerMessage: "CloudNest đã nhận yêu cầu đổi thông tin nhưng response không có credential mới. Cần đồng bộ chi tiết trước khi hiển thị thông tin cho khách." },
      })
      try {
        const detail = await getCloudNestProxy(proxy.providerProxyId)
        const refreshed = await syncInstanceFromProvider(userId, proxy, detail)
        await reconcileVisiblePendingOperations(refreshed)
      }
      catch { /* keep operation unresolved; never retry the PATCH automatically */ }
      return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
    }
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: {
        status: "completed",
        paymentStatus: "not_required",
        providerWarning: typeof remote.warning === "string" ? remote.warning : null,
        resultValue: { username: savedUsername || proxy.username },
        providerMessage: "Đã cập nhật thông tin đăng nhập Proxy.",
      },
    })
    await unlockProxyOperation(userId, proxy._id, operation._id)
    return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
  }
  catch (error) {
    const definitive = error instanceof CloudNestProxyError && (error.phase === "auth" || [400, 401, 403, 404, 429].includes(error.status))
    await ProxyOperation.updateOne({ _id: operation._id }, {
      $set: {
        status: definitive ? "failed" : "reconciliation_required",
        paymentStatus: "not_required",
        providerMessage: definitive
          ? (error instanceof Error ? error.message : "CloudNest từ chối cập nhật thông tin")
          : "Chưa xác định được CloudNest đã đổi thông tin hay chưa. Không gửi lại PATCH; hãy đồng bộ chi tiết Proxy trước.",
      },
    })
    if (definitive) {
      await unlockProxyOperation(userId, proxy._id, operation._id)
      throw providerErrorToTrpc(error)
    }
    logger.error("CloudNest Proxy credential change result unknown", { module: "proxy-lifecycle", operationId: String(operation._id), error })
    return serializeOperation(await ProxyOperation.findById(operation._id).lean(), false)
  }
}
export async function checkProxyForUser(userId: Types.ObjectId | string, proxyId: string) {
  await connectDB()
  const proxy = await getOwnedProxy(userId, proxyId)
  if (proxy.status !== "active" || (proxy.expiresAt && new Date(proxy.expiresAt).getTime() < Date.now())) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chỉ có thể kiểm tra Proxy đang hoạt động" })
  }
  try {
    await cloudNestProxyCheckLimiter.consume("cloudnest-api-account")
  }
  catch {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Đã đạt giới hạn kiểm tra Proxy của CloudNest (20 lượt/phút). Vui lòng thử lại sau." })
  }
  const result = await checkCloudNestProxy(proxy.providerProxyId)
  const remote = responseData(result)
  const check = remote.check && typeof remote.check === "object" ? remote.check : remote
  if (typeof check.ok !== "boolean")
    throw new TRPCError({ code: "BAD_GATEWAY", message: "CloudNest không trả kết quả kiểm tra Proxy hợp lệ" })
  const previousCheckedAt = String(proxy.check?.checked_at || "")
  const currentCheckedAt = String(check.checked_at || "")
  // CloudNest caches the same Proxy check for 10 seconds. Do not count the
  // identical cached failure as a second independent failure.
  const sameCachedCheck = Boolean(previousCheckedAt && currentCheckedAt && previousCheckedAt === currentCheckedAt)
  const nextFailureCount = check.ok ? 0 : sameCachedCheck ? Number(proxy.healthFailureCount || 0) : Number(proxy.healthFailureCount || 0) + 1
  const health = check.ok ? "healthy" : nextFailureCount >= 2 ? "unhealthy" : proxy.health || "unknown"
  await ProxyInstance.updateOne({ _id: proxy._id, userId }, {
    $set: {
      check,
      health,
      healthFailureCount: nextFailureCount,
    },
  })
  return { check, health }
}
export async function refreshProxyInstanceForUser(userId: Types.ObjectId | string, proxyId: string) {
  await connectDB()
  const proxy = await getOwnedProxy(userId, proxyId)
  const detail = await getCloudNestProxy(proxy.providerProxyId)
  const refreshed = await syncInstanceFromProvider(userId, proxy, detail)
  await reconcileVisiblePendingOperations(refreshed)
  const finalProxy = await ProxyInstance.findOne({ _id: proxy._id, userId }).select("+passwordEnc").lean() as any
  return serializeProxyInstance(finalProxy)
}
export async function exportMyActiveProxies(userId: Types.ObjectId | string) {
  await connectDB()
  const now = new Date()
  const proxies = await ProxyInstance.find({
    userId,
    status: "active",
    $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }],
  }).select("+passwordEnc ip port username passwordEnc").sort({ ip: 1, port: 1 }).lean() as any[]
  const lines = proxies.map((proxy) => {
    const password = decryptValue(proxy.passwordEnc) || ""
    if (!password)
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Không thể giải mã thông tin đăng nhập Proxy ${proxy.ip}:${proxy.port}; không xuất file thiếu dữ liệu.` })
    return `${proxy.ip}:${proxy.port}:${proxy.username}:${password}`
  })
  return lines.join("\r\n") + (lines.length ? "\r\n" : "")
}
export async function listMyUnresolvedProxyOperations(userId: Types.ObjectId | string) {
  await connectDB()
  const items = await ProxyOperation.find({
    userId,
    status: { $in: ["processing", "pending", "reconciliation_required"] },
  }).sort({ updatedAt: -1 }).limit(50).lean() as any[]
  return items.map((item) => serializeOperation(item, false))
}
export async function listAdminProxyOperations(input: {
  page: number
  limit: number
  status?: string
}) {
  await connectDB()
  const query: Record<string, unknown> = input.status ? { status: input.status } : { status: { $in: ["processing", "pending", "reconciliation_required"] } }
  const skip = (input.page - 1) * input.limit
  const [items, total] = await Promise.all([
    ProxyOperation.find(query)
      .populate("userId", "username email")
      .populate("instanceId", "ip port type")
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(input.limit)
      .lean() as any,
    ProxyOperation.countDocuments(query),
  ])
  return {
    items: (items as any[]).map((operation) => ({
      id: String(operation._id),
      user: operation.userId ? { id: String(operation.userId._id), username: operation.userId.username, email: operation.userId.email } : null,
      proxy: operation.instanceId ? { id: String(operation.instanceId._id), ip: operation.instanceId.ip, port: operation.instanceId.port, type: operation.instanceId.type } : null,
      action: operation.action,
      status: operation.status,
      paymentStatus: operation.paymentStatus,
      reservedAmount: operation.reservedAmount,
      chargedAmount: operation.chargedAmount,
      providerChargedVnd: operation.providerChargedVnd,
      message: operation.providerMessage,
      warning: operation.providerWarning,
      createdAt: operation.createdAt,
      updatedAt: operation.updatedAt,
    })),
    total,
    page: input.page,
    limit: input.limit,
    totalPages: Math.max(1, Math.ceil(total / input.limit)),
  }
}
export async function refreshProxyOperationAsAdmin(operationId: string) {
  await connectDB()
  const operation = await ProxyOperation.findById(operationId).lean() as any
  if (!operation)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy thao tác Proxy" })
  const proxy = await ProxyInstance.findById(operation.instanceId).select("+passwordEnc").lean() as any
  if (!proxy)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy Proxy liên quan đến thao tác" })
  const detail = await getCloudNestProxy(proxy.providerProxyId)
  const refreshed = await syncInstanceFromProvider(operation.userId, proxy, detail)
  await reconcileVisiblePendingOperations(refreshed)
  const current = await ProxyOperation.findById(operationId).lean()
  return serializeOperation(current, false)
}
export async function reconcileProxyOperationFailedByAdmin(input: {
  operationId: string
  evidence: string
}) {
  await connectDB()
  const operation = await ProxyOperation.findById(input.operationId).lean() as any
  if (!operation)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy thao tác Proxy" })
  if (!["pending", "reconciliation_required", "processing"].includes(operation.status)) {
    throw new TRPCError({ code: "CONFLICT", message: "Thao tác này không ở trạng thái cần đối soát" })
  }
  if (operation.status === "processing") {
    const lastUpdate = new Date(operation.updatedAt || operation.createdAt).getTime()
    if (!Number.isFinite(lastUpdate) || Date.now() - lastUpdate < STALE_OPERATION_MS) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thao tác vẫn còn trong thời gian xử lý an toàn. Hãy đồng bộ lại sau ít phút." })
    }
  }
  if (operation.paymentStatus === "paid") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thao tác đã thu tiền. Không được giải phóng tiền bằng thao tác xác nhận thất bại; cần xử lý hoàn tiền riêng sau khi đối soát." })
  }
  const finalPaymentStatus: "released" | "not_required" = operation.paymentStatus === "not_required" ? "not_required" : "released"
  if (operation.paymentStatus === "reserved") {
    const released = await releaseBalanceReservationAtomic(operation.userId, operation.reservedAmount, String(operation._id))
    if (!released)
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể giải phóng khoản giữ ví; kiểm tra sổ ví trước khi xử lý lại" })
  }
  else if (operation.paymentStatus === "reservation_pending") {
    // A crash can occur after the wallet reserve succeeds but before the
    // operation document is updated to paymentStatus=reserved.
    const wallet = await User.findById(operation.userId).select("balanceReservations").lean() as any
    const reservation = wallet?.balanceReservations?.[String(operation._id)]
    if (reservation?.status === "reserved") {
      if (Number(reservation.amount) !== Number(operation.reservedAmount)) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Khoản giữ ví không khớp với đơn thao tác; cần kiểm tra sổ ví thủ công." })
      }
      const released = await releaseBalanceReservationAtomic(operation.userId, operation.reservedAmount, String(operation._id))
      if (!released)
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể giải phóng khoản giữ ví đang tồn tại" })
    }
    else if (reservation?.status === "consumed") {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Sổ ví cho thấy khoản tiền đã được tiêu thụ; không thể xác nhận thất bại tự động." })
    }
  }
  else if (operation.paymentStatus !== "not_required") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Trạng thái thanh toán của thao tác không cho phép xác nhận thất bại tự động." })
  }
  const updated = await ProxyOperation.updateOne({
    _id: operation._id,
    status: operation.status,
    paymentStatus: operation.paymentStatus,
  }, {
    $set: {
      status: "failed",
      paymentStatus: finalPaymentStatus,
      providerMessage: `Admin xác nhận CloudNest không thực hiện thao tác/không trừ tiền: ${input.evidence}`,
    },
  })
  if (!updated.modifiedCount)
    throw new TRPCError({ code: "CONFLICT", message: "Thao tác đã được xử lý bởi một tiến trình khác. Hãy tải lại danh sách." })
  await unlockProxyOperation(operation.userId, operation.instanceId, operation._id)
  return { status: "failed" as const }
}
export async function reconcileProxyOperationCompletedByAdmin(input: {
  operationId: string
  evidence: string
}) {
  await connectDB()
  const operation = await ProxyOperation.findById(input.operationId).lean() as any
  if (!operation)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy thao tác Proxy" })
  if (!["pending", "reconciliation_required", "processing"].includes(operation.status)) {
    throw new TRPCError({ code: "CONFLICT", message: "Thao tác này không ở trạng thái cần đối soát" })
  }
  if (operation.status === "processing") {
    const lastUpdate = new Date(operation.updatedAt || operation.createdAt).getTime()
    if (!Number.isFinite(lastUpdate) || Date.now() - lastUpdate < STALE_OPERATION_MS) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thao tác vẫn còn trong thời gian xử lý an toàn. Hãy đồng bộ lại sau ít phút." })
    }
  }
  let paymentStatus = operation.paymentStatus as string
  if (paymentStatus === "reservation_pending") {
    // Recover the narrow crash window where the wallet reserve/settle succeeded
    // but the operation document was not updated before the process stopped.
    const wallet = await User.findById(operation.userId).select("balanceReservations").lean() as any
    const reservation = wallet?.balanceReservations?.[String(operation._id)]
    if (Number(reservation?.amount) !== Number(operation.reservedAmount)) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không tìm thấy khoản giữ ví tương ứng hoặc số tiền không khớp. Không thể chốt thao tác thành công." })
    }
    if (reservation.status === "reserved") {
      const repaired = await ProxyOperation.updateOne({
        _id: operation._id,
        status: operation.status,
        paymentStatus: "reservation_pending",
      }, { $set: { paymentStatus: "reserved" } }, { timestamps: false })
      if (!repaired.modifiedCount) {
        throw new TRPCError({ code: "CONFLICT", message: "Trạng thái khoản giữ ví vừa thay đổi. Hãy tải lại thao tác trước khi đối soát." })
      }
      paymentStatus = "reserved"
    }
    else if (reservation.status === "consumed" && Number(reservation.chargedAmount) === Number(operation.reservedAmount)) {
      const repaired = await ProxyOperation.updateOne({
        _id: operation._id,
        status: operation.status,
        paymentStatus: "reservation_pending",
      }, { $set: { paymentStatus: "paid", chargedAmount: operation.reservedAmount } }, { timestamps: false })
      if (!repaired.modifiedCount) {
        throw new TRPCError({ code: "CONFLICT", message: "Trạng thái thanh toán vừa thay đổi. Hãy tải lại thao tác trước khi đối soát." })
      }
      paymentStatus = "paid"
    }
    else {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Sổ ví không ghi nhận khoản giữ hoặc khoản thu thành công. Cần đối soát thủ công trước khi chốt." })
    }
  }
  if (!["reserved", "paid", "not_required"].includes(paymentStatus)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Trạng thái thanh toán không cho phép chốt thao tác." })
  }
  // Verify the provider's current state before charging the customer or marking
  // an ambiguous operation completed. Admin evidence is retained for audit only;
  // it does not replace a fresh provider-side state check.
  const proxy = await ProxyInstance.findOne({ _id: operation.instanceId, userId: operation.userId }).select("+passwordEnc").lean() as any
  if (!proxy)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy Proxy liên quan đến thao tác" })
  const detail = await getCloudNestProxy(proxy.providerProxyId)
  const refreshed = await syncInstanceFromProvider(operation.userId, proxy, detail)
  if (!operationIsReflected(operation, refreshed)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chi tiết CloudNest hiện chưa phản ánh thao tác này. Chưa chốt tiền; hãy kiểm tra lại hoặc xử lý thất bại sau khi có bằng chứng." })
  }
  if (paymentStatus === "reserved") {
    const settled = await settleBalanceReservationAtomic(operation.userId, operation.reservedAmount, operation.reservedAmount, String(operation._id))
    if (!settled)
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể chốt khoản giữ ví; kiểm tra sổ ví trước khi xử lý lại" })
    if (!settled.idempotent && operation.reservedAmount > 0) {
      logBalanceChange({
        userId: operation.userId,
        moneyBefore: settled.moneyBefore,
        moneyAfter: settled.moneyAfter,
        moneyChange: -operation.reservedAmount,
        content: `Admin xác nhận thao tác Proxy đã thực hiện (${operation.action})`,
        module: "proxy-lifecycle",
        orderId: String(operation._id),
      })
    }
  }
  const updated = await ProxyOperation.updateOne({
    _id: operation._id,
    status: operation.status,
    paymentStatus,
  }, {
    $set: {
      status: "completed",
      paymentStatus: paymentStatus === "not_required" ? "not_required" : "paid",
      chargedAmount: paymentStatus === "not_required" ? 0 : operation.reservedAmount,
      providerMessage: `Admin xác nhận CloudNest đã thực hiện thao tác: ${input.evidence}`,
      resultValue: operation.action === "renew" ? { expiresAt: refreshed.expiresAt } : operation.action === "change_type" ? { type: refreshed.type } : { username: refreshed.username },
    },
  })
  if (!updated.modifiedCount)
    throw new TRPCError({ code: "CONFLICT", message: "Thao tác đã được xử lý bởi một tiến trình khác. Hãy tải lại danh sách." })
  await unlockProxyOperation(operation.userId, operation.instanceId, operation._id)
  return { status: "completed" as const }
}

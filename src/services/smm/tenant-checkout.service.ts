import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { isIP } from "node:net"
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { SmmTenant } from "@/models/smm-tenant.model"
import { SmmTenantApiKey } from "@/models/smm-tenant-api-key.model"
import { SmmApiRateWindow } from "@/models/smm-api-rate-window.model"
import { User } from "@/models/user.model"
import { SmmTenantCheckout } from "@/models/smm-tenant-checkout.model"
import { SmmOrder } from "@/models/smm-order.model"
import { reserveLiveSmmOrder } from "./live-checkout.service"
import { getSmmQuote } from "./catalog.service"
import { normalizeChildDomain } from "@/lib/smm/child-panel"
import { smmV2MaxDailyVnd, smmV2MaxOrderVnd } from "@/lib/smm/api-v2-live"
import { safeSmmV2Balance, externalSmmOrderStatus } from "@/lib/smm/api-contract"
import { trustedSmmClientIp } from "./api-key.service"

const sha = (s: string) => createHash("sha256").update(s).digest("hex")
function tenantCheckoutConfigured() {
  return process.env.NODE_ENV === "production" && process.env.SMM_MODE === "live" &&
    process.env.SMM_CHECKOUT_ENABLED === "true" && process.env.SMM_LIVE_SEND_ENABLED === "true" &&
    process.env.SMM_CHILD_PANEL_ENABLED === "true" && process.env.SMM_CHILD_SAAS_ENABLED === "true" &&
    process.env.SMM_CHILD_CHECKOUT_ENABLED === "true"
}
/** Rotate one tenant-only key; no permission to see or alter other VNHOST wallets. */
export async function rotateMyChildCheckoutKey(ownerId: string, ips: string[]) {
  if (!tenantCheckoutConfigured()) throw new Error("Child checkout chưa được bật")
  if (!Array.isArray(ips) || ips.length < 1 || ips.length > 10 ||
      ips.some(ip => isIP(ip) === 0) || new Set(ips).size !== ips.length ||
      !["cf-connecting-ip", "x-real-ip"].includes(process.env.SMM_TRUSTED_CLIENT_IP_HEADER ?? "")) {
    throw new Error("Tenant checkout yêu cầu whitelist IP và proxy tin cậy")
  }
  await connectDB()
  const owner = new Types.ObjectId(ownerId)
  const tenant = await SmmTenant.findOne({ ownerId: owner, state: "ACTIVE" }).lean()
  if (!tenant) throw new Error("Tên miền tenant chưa hoạt động HTTPS")
  const secret = `smmt_${randomBytes(32).toString("hex")}`
  const expiresAt = new Date(Date.now() + 90 * 86400000)
  await SmmTenantApiKey.findOneAndUpdate({ tenantId: tenant._id }, { $set: {
    tenantId: tenant._id, ownerId: owner, prefix: secret.slice(0, 17), keyHash: sha(secret),
    status: "active", expiresAt, ipWhitelist: ips, lastUsedAt: null,
  } }, { upsert: true, new: true, runValidators: true })
  return { key: secret, prefix: secret.slice(0, 17), expiresAt, domain: tenant.domain }
}
export async function revokeMyChildCheckoutKey(ownerId: string) {
  await connectDB()
  const tenant = await SmmTenant.findOne({ ownerId: new Types.ObjectId(ownerId) }).lean()
  if (tenant) await SmmTenantApiKey.updateOne({ tenantId: tenant._id, ownerId: tenant.ownerId },
    { $set: { status: "revoked" } })
  return { revoked: true }
}
export async function childCheckoutKeyInfo(ownerId: string) {
  await connectDB()
  const tenant = await SmmTenant.findOne({ ownerId: new Types.ObjectId(ownerId) }).lean()
  if (!tenant) return null
  const key = await SmmTenantApiKey.findOne({ tenantId: tenant._id }).lean()
  return key ? { prefix: key.prefix, status: key.status, expiresAt: key.expiresAt,
    lastUsedAt: key.lastUsedAt ?? null } : null
}

export async function authenticateTenantCheckout(request: Request) {
  if (!tenantCheckoutConfigured()) throw new Error("TENANT_DISABLED")
  const authorization = request.headers.get("authorization") ?? ""
  if (!/^Bearer smmt_[a-f0-9]{64}$/.test(authorization)) throw new Error("UNAUTHORIZED")
  const raw = authorization.slice(7)
  const hostname = (request.headers.get("host") ?? "").toLowerCase()
  if (!hostname || hostname.includes(":") || hostname.includes("/") || hostname.includes("@")) throw new Error("INVALID_HOST")
  let domain: string
  try { domain = normalizeChildDomain(hostname) } catch { throw new Error("INVALID_HOST") }
  await connectDB()
  const key = await SmmTenantApiKey.findOne({ prefix: raw.slice(0, 17), status: "active",
    expiresAt: { $gt: new Date() } }).select("+keyHash")
  const actual = Buffer.from(sha(raw), "hex")
  const expected = Buffer.from(key?.keyHash ?? "0".repeat(64), "hex")
  if (!key || !timingSafeEqual(actual, expected)) throw new Error("UNAUTHORIZED")
  const tenant = await SmmTenant.findOne({ _id: key.tenantId, ownerId: key.ownerId,
    domain, state: "ACTIVE" }).lean()
  if (!tenant) throw new Error("TENANT_INACTIVE")
  const ip = trustedSmmClientIp(request.headers)
  if (!ip || !key.ipWhitelist.includes(ip)) throw new Error("IP_DENIED")
  const owner = await User.findOne({ _id: tenant.ownerId, banned: 0 }).select("money reservedMoney banned").lean()
  if (!owner) throw new Error("OWNER_INACTIVE")
  const start = new Date(Math.floor(Date.now() / 60000) * 60000)
  try {
    const slot = await SmmApiRateWindow.findOneAndUpdate({ keyId: key._id,
      windowStart: start, count: { $lt: 20 } },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(start.getTime() + 120000) } },
    { upsert: true, new: true })
    if (!slot) throw new Error("RATE_LIMIT")
  } catch (error) {
    if (error !== null && typeof error === "object" && "code" in error && error.code === 11000) throw new Error("RATE_LIMIT")
    throw error
  }
  await SmmTenantApiKey.updateOne({ _id: key._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {})
  return { tenant, owner, keyId: String(key._id) }
}

/** All tenant orders are charged to the OWNERS's shared VNHOST wallet; downstream
 * customer billing is an external business concern (no synthetic subwallets). */
export async function executeTenantCheckout(tenant: { _id: Types.ObjectId; ownerId: Types.ObjectId },
  owner: { money: number; reservedMoney: number }, apiKeyId: string, command:
  | { action: "balance" }
  | { action: "quote"; serviceId: string; quantity: number }
  | { action: "status"; requestId: string }
  | { action: "add"; serviceId: string; quantity: number; targetLink: string;
      expectedTotalVnd: number; requestId: string; clientRef: string }) {
  if (command.action === "balance") return { balance: safeSmmV2Balance(owner.money, owner.reservedMoney), currency: "VND" }
  if (command.action === "quote") return getSmmQuote(command.serviceId, command.quantity, String(tenant.ownerId))
  if (command.action === "status") {
    const receipt = await SmmTenantCheckout.findOne({ tenantId: tenant._id, requestId: command.requestId }).lean()
    if (!receipt) return { error: "ORDER_NOT_FOUND" }
    const order = await SmmOrder.findOne({ _id: receipt.orderId, tenantId: tenant._id,
      userId: tenant.ownerId, qaSandbox: false }).lean()
    if (!order) throw new Error("TENANT_ORDER_INCONSISTENT")
    return { order: String(order._id), requestId: receipt.requestId, clientRef: receipt.clientRef,
      status: externalSmmOrderStatus(order.status), chargedVnd: order.chargedVnd,
      refundedVnd: order.refundedVnd }
  }
  if (command.expectedTotalVnd > smmV2MaxOrderVnd(process.env.SMM_CHILD_MAX_ORDER_VND)) throw new Error("TENANT_LIMIT")
  const tenantKey = `t${sha(`${tenant._id}:${command.requestId}`)}`
  const order = await reserveLiveSmmOrder({ userId: String(tenant.ownerId),
    serviceId: command.serviceId, quantity: command.quantity,
    targetLink: command.targetLink, expectedTotalVnd: command.expectedTotalVnd,
    clientIdempotencyKey: tenantKey, apiDailyLimitVnd: smmV2MaxDailyVnd(process.env.SMM_V2_MAX_DAILY_VND),
    tenantId: String(tenant._id), tenantApiKeyId: apiKeyId, tenantRequestId: command.requestId,
    tenantClientRef: command.clientRef,
    tenantDailyLimitVnd: smmV2MaxDailyVnd(process.env.SMM_CHILD_MAX_DAILY_VND),
  })
  return { order: order.orderId, status: externalSmmOrderStatus(order.status),
    reservedVnd: order.reservedVnd, idempotent: order.idempotent, currency: "VND" }
}

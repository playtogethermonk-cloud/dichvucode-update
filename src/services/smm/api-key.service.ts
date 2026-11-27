import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { isIP } from "node:net"
import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { smmReadOnlyApiEnabled } from "@/lib/smm/api-contract"
import { smmV2WriteApiEnabled } from "@/lib/smm/api-v2-live"
import { SmmApiKey } from "@/models/smm-api-key.model"
import { SmmApiRateWindow } from "@/models/smm-api-rate-window.model"
import { User } from "@/models/user.model"

function sha256(value: string): string { return createHash("sha256").update(value).digest("hex") }
function canUseApi(): boolean { return smmReadOnlyApiEnabled(process.env.SMM_MODE, process.env.SMM_READONLY_API_ENABLED) }
export async function smmApiKeyInfo(userId: string) {
  await connectDB()
  const key = await SmmApiKey.findOne({ userId: new Types.ObjectId(userId) }).lean()
  return key ? { prefix: key.prefix, status: key.status, expiresAt: key.expiresAt, lastUsedAt: key.lastUsedAt ?? null, rateLimitPerMin: key.rateLimitPerMin, scopes: key.scopes?.length ? key.scopes : ["read"] } : null
}
/** Rotates the sole active key; plain key is returned exactly once. */
export async function rotateSmmApiKey(userId: string, label: string,
  scope: "read" | "orders.write" = "read", ipWhitelist: string[] = []) {
  if (!Array.isArray(ipWhitelist) || ipWhitelist.length > 10 ||
      ipWhitelist.some(ip => typeof ip !== "string" || isIP(ip) === 0) ||
      new Set(ipWhitelist).size !== ipWhitelist.length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Danh sách IP API không hợp lệ" })
  }
  // Existing read-only clients can remain without an allowlist; money-writing
  // reseller API credentials require a proxy-verified source IP allowlist.
  if (scope === "orders.write" && (ipWhitelist.length === 0 ||
      !["cf-connecting-ip", "x-real-ip"].includes(process.env.SMM_TRUSTED_CLIENT_IP_HEADER ?? ""))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "API đặt đơn yêu cầu whitelist IP và proxy tin cậy" })
  }
  if (scope === "orders.write" && !smmV2WriteApiEnabled({ mode: process.env.SMM_MODE,
    flag: process.env.SMM_V2_WRITE_API_ENABLED, checkout: process.env.SMM_CHECKOUT_ENABLED,
    send: process.env.SMM_LIVE_SEND_ENABLED, nodeEnv: process.env.NODE_ENV })) {
    throw new TRPCError({ code: "FORBIDDEN", message: "API đặt đơn SMMv2 chưa được kích hoạt" })
  }
  if (!canUseApi()) throw new TRPCError({ code: "FORBIDDEN", message: "API SMM chưa được kích hoạt" })
  await connectDB()
  const key = `smm_${randomBytes(32).toString("hex")}`
  const prefix = key.slice(0, 16)
  const expiresAt = new Date(Date.now() + 90 * 86_400_000)
  await SmmApiKey.findOneAndUpdate({ userId: new Types.ObjectId(userId) }, {
    $set: { label, prefix, keyHash: sha256(key), status: "active", expiresAt, lastUsedAt: null, ipWhitelist, rateLimitPerMin: scope === "orders.write" ? 20 : 60, scopes: scope === "orders.write" ? ["read", "orders.write"] : ["read"] },
  }, { upsert: true, new: true, setDefaultsOnInsert: true })
  return { key, prefix, expiresAt, scopes: scope === "orders.write" ? ["read", "orders.write"] : ["read"] } // Never log this key or send it in analytics.
}
export async function revokeSmmApiKey(userId: string) {
  await connectDB()
  await SmmApiKey.updateOne({ userId: new Types.ObjectId(userId) }, { $set: { status: "revoked" } })
  return { revoked: true as const }
}

export async function authenticateSmmApiKey(rawKey: string, clientIp: string | null) {
  if (!canUseApi()) throw new Error("API SMM chưa được kích hoạt")
  if (!/^smm_[a-f0-9]{64}$/.test(rawKey)) throw new Error("API key không hợp lệ")
  await connectDB()
  const key = await SmmApiKey.findOne({ prefix: rawKey.slice(0, 16), status: "active", expiresAt: { $gt: new Date() } }).select("+keyHash")
  const actual = Buffer.from(sha256(rawKey), "hex")
  const expected = Buffer.from(key?.keyHash || "0".repeat(64), "hex")
  if (!key || !timingSafeEqual(actual, expected)) throw new Error("API key không hợp lệ")
  if (key.ipWhitelist.length && (!clientIp || !key.ipWhitelist.includes(clientIp))) throw new Error("IP không được phép")
  const user = await User.findById(key.userId).select("banned money reservedMoney").lean()
  if (!user || user.banned === 1) throw new Error("Tài khoản không hợp lệ")
  // Atomic minute limiter backed by MongoDB; duplicate-key error at limit is a rejection.
  const start = new Date(Math.floor(Date.now() / 60000) * 60000)
  try {
    const slot = await SmmApiRateWindow.findOneAndUpdate({ keyId: key._id, windowStart: start, count: { $lt: key.rateLimitPerMin } },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(start.getTime() + 2 * 60000) } },
      { upsert: true, new: true })
    if (!slot) throw new Error("Vượt giới hạn API")
  } catch (error) {
    // A unique-window conflict is the expected "budget already consumed" case.
    // Other MongoDB/network failures must NOT masquerade as a rate-limit 429.
    if (error instanceof Error && error.message === "Vượt giới hạn API") throw error
    if (error !== null && typeof error === "object" && "code" in error && error.code === 11000) {
      throw new Error("Vượt giới hạn API")
    }
    throw new Error("Hệ thống API tạm thời gián đoạn")
  }
  await SmmApiKey.updateOne({ _id: key._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {})
  return { userId: key.userId, user, scopes: key.scopes?.length ? key.scopes : ["read"] }
}
/** Do not trust arbitrary X-Forwarded-For headers from clients. */
export function trustedSmmClientIp(headers: Headers): string | null {
  const header = process.env.SMM_TRUSTED_CLIENT_IP_HEADER
  if (header !== "cf-connecting-ip" && header !== "x-real-ip") return null
  const value = headers.get(header)?.trim() ?? ""
  return value && isIP(value) !== 0 ? value : null
}

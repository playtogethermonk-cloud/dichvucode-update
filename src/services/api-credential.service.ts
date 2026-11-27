import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { ApiCredential, type IApiCredential, type ApiCredentialStatus } from "@/models/api-credential.model"
import { ApiKey } from "@/models/api-key.model"
import { signAgencyToken, verifyAgencyToken } from "@/lib/api-jwt"
import { isValidIpOrCidr } from "@/lib/ip-cidr"

export interface ApiCredentialContext {
  credentialId: Types.ObjectId
  userId: Types.ObjectId
  scopes: string[]
  ipWhitelist: string[]
  rateLimitPerMin: number
  status: ApiCredentialStatus
}

const hashSecret = (secret: string) => createHash("sha256").update(secret, "utf8").digest("hex")

function compareHash(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"))
}

function validateIdentity(apiUsername: string, apiApp: string) {
  const username = apiUsername.trim().toLowerCase()
  const app = apiApp.trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "api_username phải dài 3–64 ký tự, chỉ gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang" })
  }
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(app)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "api_app phải dài 2–64 ký tự, chỉ gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang" })
  }
  return { username, app }
}

function validateScopes(scopes: string[]) {
  const accepted = new Set<string>(["*", ...[
    "websites:read", "websites:write", "domains:read", "domains:write", "cronjobs:read", "cronjobs:write",
    "logos:read", "logos:write", "products:read", "products:write", "deposits:read", "deposits:write",
    "account:read", "hosting:read", "hosting:write", "vps:read", "vps:write", "webhooks:read", "webhooks:write",
  ]])
  const result = [...new Set(scopes.map((s) => s.trim()).filter(Boolean))]
  if (!result.length || result.some((s) => !accepted.has(s))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Danh sách scope không hợp lệ" })
  }
  return result
}

function validateIps(values: string[]) {
  const result = values.map((v) => v.trim()).filter(Boolean)
  if (result.length > 50 || result.some((v) => !isValidIpOrCidr(v))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Danh sách IP/CIDR không hợp lệ" })
  }
  return result
}

export async function createApiCredential(input: {
  userId: Types.ObjectId | string
  apiUsername: string
  apiApp: string
  scopes?: string[]
  ipWhitelist?: string[]
  rateLimitPerMin?: number
  expiresAt?: Date | null
}) {
  const { username, app } = validateIdentity(input.apiUsername, input.apiApp)
  const activeCount = await ApiCredential.countDocuments({ userId: input.userId, status: "active" })
  if (activeCount >= 20) throw new TRPCError({ code: "FORBIDDEN", message: "Mỗi tài khoản được tối đa 20 credential đang hoạt động" })
  const secret = randomBytes(32).toString("base64url")
  try {
    const doc = await ApiCredential.create({
      userId: input.userId,
      apiUsername: username,
      apiApp: app,
      secretHash: hashSecret(secret),
      scopes: validateScopes(input.scopes ?? ["*"]),
      ipWhitelist: validateIps(input.ipWhitelist ?? []),
      rateLimitPerMin: Math.max(1, Math.min(1000, Math.floor(input.rateLimitPerMin ?? 60))),
      status: "active",
      expiresAt: input.expiresAt ?? null,
    })
    return { id: String(doc._id), apiUsername: doc.apiUsername, apiApp: doc.apiApp, apiSecret: secret }
  } catch (error: any) {
    if (error?.code === 11000) throw new TRPCError({ code: "CONFLICT", message: "api_username và api_app đã được sử dụng" })
    throw error
  }
}

/**
 * Migrate old API keys to Username/App/Secret without recovering plaintext.
 * The old key's SHA-256 hash is already exactly the hash expected for api_secret,
 * so existing integrators can keep their known key as the secret during transition.
 * New identity values are shown in Profile; the owner may rotate to a fresh secret.
 */
async function migrateLegacyApiKeysForUser(userId: Types.ObjectId | string) {
  const legacyKeys = await ApiKey.find({ userId, status: { $in: ["active", "disabled"] } })
    .select("_id prefix keyHash scopes ipWhitelist rateLimitPerMin status lastUsedAt lastUsedIp expiresAt")
    .lean() as any[]
  for (const legacy of legacyKeys) {
    if (!/^[a-f0-9]{64}$/i.test(String(legacy.keyHash || ""))) continue
    const exists = await ApiCredential.exists({ legacyApiKeyId: legacy._id })
    if (exists) continue
    const username = `vn_${String(userId).replace(/[^a-f0-9]/gi, "").slice(-24).toLowerCase()}`
    const prefix = String(legacy.prefix || String(legacy.keyHash).slice(0, 8)).toLowerCase()
    const apiApp = `legacy_${prefix}`
    try {
      await ApiCredential.create({
        userId,
        apiUsername: username,
        apiApp,
        secretHash: String(legacy.keyHash).toLowerCase(),
        legacyApiKeyId: legacy._id,
        scopes: Array.isArray(legacy.scopes) && legacy.scopes.length ? legacy.scopes : ["*"],
        ipWhitelist: Array.isArray(legacy.ipWhitelist) ? legacy.ipWhitelist : [],
        rateLimitPerMin: Math.max(1, Math.min(1000, Number(legacy.rateLimitPerMin) || 60)),
        status: legacy.status === "active" ? "active" : "disabled",
        lastUsedAt: legacy.lastUsedAt ?? null,
        lastUsedIp: legacy.lastUsedIp ?? null,
        expiresAt: legacy.expiresAt ?? null,
      })
    } catch (error: any) {
      // Concurrent Profile loads may race; the unique legacyApiKeyId index makes this safe.
      if (error?.code !== 11000) throw error
    }
  }
}

export async function listMyApiCredentials(userId: Types.ObjectId | string) {
  await migrateLegacyApiKeysForUser(userId)
  const docs = await ApiCredential.find({ userId })
    .select("apiUsername apiApp scopes ipWhitelist rateLimitPerMin status lastUsedAt lastUsedIp expiresAt createdAt legacyApiKeyId")
    .sort({ createdAt: -1 }).lean() as any[]
  return docs.map((doc) => ({
    id: String(doc._id), apiUsername: doc.apiUsername, apiApp: doc.apiApp,
    scopes: doc.scopes ?? [], ipWhitelist: doc.ipWhitelist ?? [],
    rateLimitPerMin: doc.rateLimitPerMin ?? 60, status: doc.status,
    lastUsedAt: doc.lastUsedAt ?? null, lastUsedIp: doc.lastUsedIp ?? null,
    expiresAt: doc.expiresAt ?? null, createdAt: doc.createdAt, migratedFromApiKey: Boolean(doc.legacyApiKeyId),
  }))
}

export async function updateApiCredential(userId: Types.ObjectId | string, id: string, patch: {
  scopes?: string[]; ipWhitelist?: string[]; rateLimitPerMin?: number; status?: "active" | "disabled"
}) {
  const update: Record<string, unknown> = {}
  if (patch.scopes) update.scopes = validateScopes(patch.scopes)
  if (patch.ipWhitelist) update.ipWhitelist = validateIps(patch.ipWhitelist)
  if (patch.rateLimitPerMin !== undefined) update.rateLimitPerMin = Math.max(1, Math.min(1000, Math.floor(patch.rateLimitPerMin)))
  if (patch.status) update.status = patch.status
  update.cachedToken = null
  update.cachedTokenExpiresAt = null
  const doc = await ApiCredential.findOneAndUpdate({ _id: id, userId }, { $set: update }, { new: true })
  if (!doc) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy credential" })
  invalidateCredentialCache(id)
}

export async function revokeApiCredential(userId: Types.ObjectId | string, id: string) {
  const result = await ApiCredential.updateOne({ _id: id, userId }, { $set: { status: "revoked", cachedToken: null, cachedTokenExpiresAt: null } })
  if (!result.matchedCount) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy credential" })
  invalidateCredentialCache(id)
}

export async function rotateApiCredential(userId: Types.ObjectId | string, id: string) {
  const secret = randomBytes(32).toString("base64url")
  const doc = await ApiCredential.findOneAndUpdate(
    { _id: id, userId, status: { $ne: "revoked" } },
    { $set: { secretHash: hashSecret(secret), cachedToken: null, cachedTokenExpiresAt: null } },
    { new: true }
  )
  if (!doc) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy credential đang hoạt động" })
  invalidateCredentialCache(id)
  return { id: String(doc._id), apiUsername: doc.apiUsername, apiApp: doc.apiApp, apiSecret: secret }
}

export async function getOrIssueCredentialToken(input: { apiUsername: string; apiApp: string; apiSecret: string; ip: string }) {
  const { username, app } = validateIdentity(input.apiUsername, input.apiApp)
  if (input.apiSecret.length < 32 || input.apiSecret.length > 128) throw new TRPCError({ code: "UNAUTHORIZED", message: "api_secret không hợp lệ" })
  const doc = await ApiCredential.findOne({ apiUsername: username, apiApp: app }).select("+secretHash +cachedToken") as IApiCredential | null
  if (!doc || !compareHash(doc.secretHash, hashSecret(input.apiSecret))) throw new TRPCError({ code: "UNAUTHORIZED", message: "Thông tin API Username/App/Secret không chính xác" })
  if (doc.status !== "active") throw new TRPCError({ code: "FORBIDDEN", message: "API credential đã bị vô hiệu hóa hoặc thu hồi" })
  if (doc.expiresAt && doc.expiresAt.getTime() <= Date.now()) throw new TRPCError({ code: "FORBIDDEN", message: "API credential đã hết hạn" })
  const ttlGuard = 5 * 60_000
  if (doc.cachedToken && doc.cachedTokenExpiresAt && doc.cachedTokenExpiresAt.getTime() > Date.now() + ttlGuard) {
    return { token: doc.cachedToken, expiresAt: doc.cachedTokenExpiresAt, expiresIn: Math.floor((doc.cachedTokenExpiresAt.getTime() - Date.now()) / 1000), apiUsername: doc.apiUsername, apiApp: doc.apiApp }
  }
  const issued = signAgencyToken({ credentialId: doc._id, userId: doc.userId, scopes: doc.scopes })
  await ApiCredential.updateOne({ _id: doc._id }, { $set: { cachedToken: issued.token, cachedTokenExpiresAt: issued.expiresAt, lastUsedAt: new Date(), lastUsedIp: input.ip || null } })
  return { token: issued.token, expiresAt: issued.expiresAt, expiresIn: issued.expiresIn, apiUsername: doc.apiUsername, apiApp: doc.apiApp }
}

export async function resolveCredentialJwt(input: { apiUsername: string; apiApp: string; apiSecret: string; jwt: string }): Promise<ApiCredentialContext> {
  const payload = verifyAgencyToken(input.jwt)
  if (!payload) throw new TRPCError({ code: "UNAUTHORIZED", message: "auth-token không hợp lệ hoặc đã hết hạn" })
  const { username, app } = validateIdentity(input.apiUsername, input.apiApp)
  if (input.apiSecret.length < 32 || input.apiSecret.length > 128) throw new TRPCError({ code: "UNAUTHORIZED", message: "api_secret không hợp lệ" })
  const presentedHash = hashSecret(input.apiSecret)
  // Always verify against MongoDB: rotate/revoke and scope changes take effect immediately
  // across all app instances instead of relying on a process-local auth cache.
  const doc = await ApiCredential.findById(payload.kid).select("+secretHash").lean() as any
  if (!doc) throw new TRPCError({ code: "UNAUTHORIZED", message: "API credential không tồn tại" })
  if (String(payload.uid) !== String(doc.userId) || doc.apiUsername !== username || doc.apiApp !== app || !compareHash(doc.secretHash, presentedHash)) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Username/App/Secret không khớp với auth-token" })
  }
  if (doc.status !== "active") throw new TRPCError({ code: "FORBIDDEN", message: "API credential đã bị vô hiệu hóa hoặc thu hồi" })
  if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) throw new TRPCError({ code: "FORBIDDEN", message: "API credential đã hết hạn" })
  return {
    credentialId: doc._id, userId: doc.userId, scopes: doc.scopes ?? [],
    ipWhitelist: doc.ipWhitelist ?? [], rateLimitPerMin: doc.rateLimitPerMin ?? 60, status: doc.status,
  }
}

/** Kept as a no-op for callers from the previous API-key implementation. */
export function invalidateCredentialCache(_id: string | Types.ObjectId) {
  // Authentication is verified against MongoDB on every request.
}

export async function touchCredentialUsage(id: string | Types.ObjectId, ip: string) {
  void ApiCredential.updateOne({ _id: id }, { $set: { lastUsedAt: new Date(), lastUsedIp: ip || null } }).exec().catch(() => {})
}

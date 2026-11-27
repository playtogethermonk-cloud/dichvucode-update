import bcrypt from "bcryptjs"
import jwt from "jsonwebtoken"
import { requireJwtSecret } from "@/lib/jwt-secret"
import { randomBytes, createHash } from "node:crypto"
import { connectDB } from "@/lib/db"
import { User, type IUser } from "@/models/user.model"
import { getSiteOption } from "@/models/setting.model"
import { cached, invalidate } from "@/lib/cache"

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d"

const BCRYPT_ROUNDS = 12

/** Hash password with bcrypt */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS)
}

/** Compare password with hash */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

/** Generate JWT token. Optional TTL (seconds) — fallback to env JWT_EXPIRES_IN (7d default). */
export function generateToken(userId: string, admin = 0, ttlSeconds?: number): string {
  const expiresIn: string | number =
    typeof ttlSeconds === "number" && ttlSeconds >= 60 ? ttlSeconds : (JWT_EXPIRES_IN as string)
  return jwt.sign({ sub: userId, admin }, requireJwtSecret(), {
    algorithm: "HS256",
    expiresIn: expiresIn as any,
  })
}

/** Generate short-lived temp token for 2FA verification (5 min) */
export function generateTempToken(userId: string): string {
  return jwt.sign({ sub: userId, purpose: "2fa" }, requireJwtSecret(), { algorithm: "HS256", expiresIn: "5m" })
}

/** Verify temp token — returns userId or null */
export function verifyTempToken(token: string): string | null {
  const secret = requireJwtSecret() // throw on invalid runtime configuration, never swallow it
  try {
    const payload = jwt.verify(token, secret, { algorithms: ["HS256"] }) as { sub?: string; purpose?: string }
    if (payload.purpose !== "2fa" || typeof payload.sub !== "string") return null
    return payload.sub
  } catch {
    return null
  }
}

/** Verify JWT token */
export function verifyToken(token: string): { sub: string; admin?: number } | null {
  const secret = requireJwtSecret() // missing/weak secret is a server failure, not a token mismatch
  try {
    const payload = jwt.verify(token, secret, { algorithms: ["HS256"] }) as { sub?: unknown; admin?: unknown; purpose?: unknown }
    // 2FA / challenge tokens must never authenticate a normal user session.
    if (typeof payload.sub !== "string" || payload.purpose !== undefined) return null
    if (payload.admin !== undefined && typeof payload.admin !== "number") return null
    return { sub: payload.sub, ...(payload.admin === undefined ? {} : { admin: payload.admin }) }
  } catch {
    return null
  }
}

/** X05: async validation adds a revocation check only when explicitly enabled. */
export async function verifyBrowserToken(token: string) {
  const claims = verifyToken(token)
  if (!claims) return null
  const { validBrowserSession } = await import("@/services/smm/session-control.service")
  if (!await validBrowserSession(claims.sub, token)) return null
  return claims
}

/** Strip sensitive fields from user (object form) */
export function toPublicUser(user: IUser): Record<string, any> {
  const obj =
    typeof (user as any).toObject === "function"
      ? (user as any).toObject()
      : { ...(user as Record<string, any>) }
  // Public-facing wallet balance is the spendable amount. Funds temporarily
  // reserved for an in-flight VPS purchase must not appear as available to UI.
  const totalBalance = Number(obj.money ?? 0)
  const reservedBalance = Number(obj.reservedMoney ?? 0)
  obj.money = Math.max(0, totalBalance - reservedBalance)
  delete obj.password
  delete obj.token
  delete obj.otp
  delete obj.secretKey2fa
  delete obj.reservedMoney
  delete obj.balanceReservations
  return obj
}

/** Strip sensitive fields from a lean (POJO) user */
function stripSensitive(user: Record<string, any>): Record<string, any> {
  const { password, token, otp, secretKey2fa, reservedMoney, balanceReservations, ...rest } = user
  const totalBalance = Number(rest.money ?? 0)
  rest.money = Math.max(0, totalBalance - Number(reservedMoney ?? 0))
  return rest
}

/** Register a new user */
export async function registerUser(input: {
  username: string
  fullname: string
  password: string
  email: string
  refId?: string | null
}) {
  await connectDB()

  const username = input.username.toLowerCase()
  const email = input.email.toLowerCase()

  // Check existing username/email in 1 round-trip
  const existing = await User.findOne(
    { $or: [{ username }, { email }] },
    { username: 1, email: 1 }
  ).lean<{ username: string; email: string } | null>()

  if (existing) {
    if (existing.username === username) throw new Error("USERNAME_EXISTS")
    throw new Error("EMAIL_EXISTS")
  }

  const hashedPassword = await hashPassword(input.password)

  // Auto-generate 2FA secret key (hex 20 bytes = 40 chars)
  // User có thể bật 2FA sau ngay lập tức mà không cần regen
  const secretKey2fa = randomBytes(20).toString("hex")

  // Snapshot affiliate rate tại thời điểm đăng ký từ site option ck_ref.
  // Admin có thể override sau qua User.refCk để tăng hồng cho user VIP.
  const ckRefRaw = await getSiteOption("ck_ref")
  const refCkSnapshot = parseFloat(ckRefRaw || "0") || 0

  const newUser = await User.create({
    username,
    fullname: input.fullname,
    password: hashedPassword,
    email,
    refId: input.refId ?? null,
    refCk: refCkSnapshot,
    secretKey2fa,
    status2fa: 0,
  })

  return toPublicUser(newUser)
}

/** Login user by username or email */
export async function loginUser(identifier: string, password: string, ttlSeconds?: number) {
  await connectDB()

  const normalizedId = identifier.toLowerCase().trim()

  // Find by username or email
  const user = await User.findOne({
    $or: [{ username: normalizedId }, { email: normalizedId }],
  })

  if (!user) {
    throw new Error("INVALID_CREDENTIALS")
  }

  if (user.banned === 1) {
    throw new Error("ACCOUNT_BANNED")
  }

  // Password: bcrypt (modern) → sha1 → md5 fallback (legacy MySQL migrate)
  let isValid = await verifyPassword(password, user.password)
  if (!isValid && typeof user.password === "string" && user.password.length > 0) {
    const sha1 = createHash("sha1").update(password).digest("hex")
    if (user.password === sha1 || user.password === createHash("md5").update(sha1).digest("hex")) {
      isValid = true
      // Upgrade to bcrypt (best effort)
      const newHash = await hashPassword(password)
      await User.updateOne({ _id: user._id }, { $set: { password: newHash } }).catch(() => {})
    }
  }
  if (!isValid) {
    throw new Error("INVALID_CREDENTIALS")
  }

  const token = generateToken(user._id.toString(), user.admin || 0, ttlSeconds)

  // Update token in DB (best effort — không block login nếu fail)
  await User.updateOne({ _id: user._id }, { $set: { token } })

  return { user: toPublicUser(user), token }
}

async function loadCurrentUserFromDB(userId: string): Promise<Record<string, any> | null> {
  await connectDB()
  const user = await User.findById(userId)
    .select("-password -token -otp -secretKey2fa")
    .lean<Record<string, any> | null>()
  if (!user) return null
  return stripSensitive(user)
}

/**
 * Get current user — Redis cache 5s. Mọi protected procedure dùng nên cần cache.
 * Tradeoff: ban/role-change có hiệu lực sau ≤5s, đủ ngắn cho UX.
 */
export async function getCurrentUser(userId: string) {
  if (!/^[a-f\d]{24}$/i.test(userId)) return null
  return await cached(`auth:user:${userId}`, 5, () => loadCurrentUserFromDB(userId))
}

/** Force reload user — gọi sau khi update profile/role/ban. */
export function invalidateCurrentUser(userId: string): void {
  void invalidate(`auth:user:${userId}`)
}

/** Logout — invalidate token in DB + clear cache. */
export async function logoutUser(userId: string) {
  await connectDB()
  await User.updateOne({ _id: userId }, { $set: { token: null } })
  invalidateCurrentUser(userId)
}

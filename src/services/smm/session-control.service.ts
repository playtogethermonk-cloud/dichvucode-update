import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { AuthBrowserSession } from "@/models/auth-browser-session.model"
import { digestBrowserToken, safeDeviceLabel, sessionControlEnabled } from "@/lib/smm/session-control"
const enabled = () => sessionControlEnabled(process.env.SMM_SESSION_CONTROL_ENABLED)
const isOid = (id: string) => /^[0-9a-f]{24}$/i.test(id)

/** Must be called after successful primary authentication, never on 2FA challenge tokens. */
export async function registerBrowserSession(userId: string, token: string, ttlSeconds: number,
  userAgent?: string | null) {
  if (!enabled()) return
  if (!isOid(userId) || !Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 60 * 60 * 24 * 365) {
    throw new Error("INVALID_SESSION_REGISTRATION")
  }
  await connectDB()
  await AuthBrowserSession.create({ userId: new Types.ObjectId(userId), tokenDigest: digestBrowserToken(token),
    deviceLabel: safeDeviceLabel(userAgent), expiresAt: new Date(Date.now() + ttlSeconds * 1000), revokedAt: null })
}
/** When enabled, missing session registration or database failure MUST reject the request. */
export async function validBrowserSession(userId: string, token: string): Promise<boolean> {
  if (!enabled()) return true
  if (!isOid(userId)) return false
  try {
    await connectDB()
    return Boolean(await AuthBrowserSession.exists({ userId: new Types.ObjectId(userId),
      tokenDigest: digestBrowserToken(token), revokedAt: null, expiresAt: { $gt: new Date() } }))
  } catch {
    return false
  }
}
export async function listMyBrowserSessions(userId: string, currentToken: string) {
  if (!enabled()) return { enabled: false, sessions: [] as Array<{ id: string; current: boolean; deviceLabel: string; createdAt: string; expiresAt: string }> }
  await connectDB()
  const digest = digestBrowserToken(currentToken)
  const rows = await AuthBrowserSession.find({ userId: new Types.ObjectId(userId),
    revokedAt: null, expiresAt: { $gt: new Date() } }).select("+tokenDigest deviceLabel expiresAt createdAt")
    .sort({ createdAt: -1 }).limit(30).lean()
  return { enabled: true, sessions: rows.map(row => ({ id: String(row._id),
    current: row.tokenDigest === digest, deviceLabel: row.deviceLabel,
    createdAt: new Date(row.createdAt).toISOString(), expiresAt: row.expiresAt.toISOString() })) }
}
/** Users may revoke a different session; current session is revoked through normal logout. */
export async function revokeMyBrowserSession(userId: string, currentToken: string, targetId: string) {
  if (!enabled()) throw new Error("SESSION_CONTROL_DISABLED")
  if (!isOid(targetId)) throw new Error("INVALID_SESSION_ID")
  await connectDB()
  const current = digestBrowserToken(currentToken)
  const row = await AuthBrowserSession.findOneAndUpdate({ _id: new Types.ObjectId(targetId),
    userId: new Types.ObjectId(userId), tokenDigest: { $ne: current }, revokedAt: null },
  { $set: { revokedAt: new Date() } }, { new: true }).select("_id").lean()
  return { revoked: Boolean(row) }
}
export async function revokeCurrentBrowserSession(userId: string, token: string) {
  if (!enabled()) return
  await connectDB()
  await AuthBrowserSession.updateOne({ userId: new Types.ObjectId(userId), tokenDigest: digestBrowserToken(token) },
    { $set: { revokedAt: new Date() } })
}

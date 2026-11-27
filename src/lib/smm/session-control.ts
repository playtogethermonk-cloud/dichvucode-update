import { createHash } from "node:crypto"
/** X05: opt-in registry; never use the raw JWT as a database key or in API responses. */
export const sessionControlEnabled = (value: unknown) => value === "true"
export function digestBrowserToken(token: string): string {
  if (!token || token.length > 8192) throw new Error("INVALID_SESSION_TOKEN")
  return createHash("sha256").update(token).digest("hex")
}
export function safeDeviceLabel(userAgent: string | null | undefined): string {
  const agent = (userAgent ?? "").slice(0, 512)
  if (/Android/i.test(agent)) return "Android"
  if (/iPhone|iPad/i.test(agent)) return "iPhone/iPad"
  if (/Windows/i.test(agent)) return "Windows"
  if (/Macintosh|Mac OS/i.test(agent)) return "macOS"
  if (/Linux/i.test(agent)) return "Linux"
  return "Thiết bị không xác định"
}
export function sessionIsLive(revokedAt: Date | null, expiresAt: Date, now = new Date()) {
  return !revokedAt && expiresAt.getTime() > now.getTime()
}

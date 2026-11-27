/** Pure security boundary for the *QA-only* SMM manual review API. */
import { createHash, timingSafeEqual } from "node:crypto"
export function smmManualApiEnabled(config: {
  nodeEnv?: string; mode?: string; enabled?: string; checkout?: string;
  expectedDb?: string; connectedDb?: string
}) {
  return config.nodeEnv === "development" && config.mode === "mock" &&
    config.enabled === "STAGING_ONLY_I_ACCEPT" && config.checkout === "false" &&
    typeof config.expectedDb === "string" &&
    /(?:^|[_-])(staging|sandbox|test|qa)(?:$|[_-])/i.test(config.expectedDb) &&
    config.expectedDb === config.connectedDb
}
export function smmManualApiAuthorized(authHeader: string | null, secret: string | undefined) {
  if (!secret || secret.length < 32 || !/^[\x21-\x7e]+$/.test(secret)) return false
  if (!authHeader?.startsWith("Bearer ")) return false
  const token = authHeader.slice(7)
  if (token.length < 32 || token.length > 256) return false
  return timingSafeEqual(createHash("sha256").update(token).digest(), createHash("sha256").update(secret).digest())
}
export function validateSmmManualReview(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Dữ liệu không hợp lệ")
  const body = input as Record<string, unknown>
  if (Object.keys(body).some(k => !["orderId", "requestId", "note"].includes(k))) throw new Error("Trường không được hỗ trợ")
  const { orderId, requestId, note } = body
  if (typeof orderId !== "string" || !/^[0-9a-f]{24}$/i.test(orderId)) throw new Error("Mã đơn không hợp lệ")
  if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)) throw new Error("Mã yêu cầu không hợp lệ")
  if (typeof note !== "string" || note.trim().length < 5 || note.trim().length > 500 || /[\x00-\x08\x0b-\x1f]/.test(note)) throw new Error("Ghi chú không hợp lệ")
  return { orderId, requestId, note: note.trim() }
}

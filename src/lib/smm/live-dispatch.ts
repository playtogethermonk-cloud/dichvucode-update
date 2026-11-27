/** P45 production boundaries: deterministic, without credentials, DB, or network. */
import { createHash, timingSafeEqual } from "node:crypto"
import { canonicalSmmUpstreamOrderId, classifySmmAddResponse, classifySmmAddTransportFailure } from "./upstream-add-protocol"
import { normalizeSmmTargetLink } from "./batch-plan"

export type LiveDispatchAction = "add" | "cancel" | "refill"
export type LiveDispatchDecision =
  | { outcome: "ACCEPTED"; orderId: string; retry: false }
  | { outcome: "UNKNOWN"; reason: "PANEL_ERROR" | "AMBIGUOUS_RESPONSE" | "TRANSPORT_FAILURE"; retry: false }

export function assertLiveCheckoutConfig(config: {
  nodeEnv?: string; mode?: string; checkout?: string; send?: string; allowlist?: string; workerSecret?: string
}): void {
  if (config.nodeEnv !== "production" || config.mode !== "live" ||
      config.checkout !== "true" || config.send !== "true" ||
      typeof config.allowlist !== "string" || !config.allowlist.trim() ||
      !config.workerSecret || !/^[A-Za-z0-9_.-]{32,512}$/.test(config.workerSecret)) {
    throw new Error("P45 live checkout chưa được cấu hình đầy đủ")
  }
}
export function liveCheckoutConfigured() {
  return process.env.NODE_ENV === "production" && process.env.SMM_MODE === "live" &&
    process.env.SMM_CHECKOUT_ENABLED === "true" && process.env.SMM_LIVE_SEND_ENABLED === "true" &&
    Boolean(process.env.SMM_PROVIDER_HOST_ALLOWLIST?.trim()) &&
    Boolean(process.env.SMM_LIVE_WORKER_SECRET && /^[A-Za-z0-9_.-]{32,512}$/.test(process.env.SMM_LIVE_WORKER_SECRET))
}
export function assertLiveOrderKey(key: string) {
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(key)) throw new Error("Idempotency key phải dài 10–100 ký tự")
}
export function assertLiveOrderAmount(amount: number): number {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000_000) {
    throw new Error("Số tiền SMM ngoài phạm vi an toàn")
  }
  return amount
}
export function liveOrderFingerprint(input: { userId: string; serviceId: string; targetLink: string; quantity: number; expectedTotalVnd?: number }) {
  if (!/^[a-f\d]{24}$/i.test(input.userId) || !/^[a-f\d]{24}$/i.test(input.serviceId) ||
      !Number.isSafeInteger(input.quantity) || input.quantity <= 0 || input.quantity > 1_000_000_000) {
    throw new Error("Yêu cầu đặt SMM không hợp lệ")
  }
  if (input.expectedTotalVnd !== undefined) assertLiveOrderAmount(input.expectedTotalVnd)
  // P45.6 binds the quoted VND amount too. The old P45.1 hash omitted amount;
  // legacy rows are accepted only when their held amount equals the same quote.
  return createHash("sha256").update(JSON.stringify([
    input.userId.toLowerCase(), input.serviceId.toLowerCase(), normalizeSmmTargetLink(input.targetLink), input.quantity,
    ...(input.expectedTotalVnd === undefined ? [] : [input.expectedTotalVnd]),
  ])).digest("hex")
}
/** Never return a fake success. Upstream rejection/errors are ambiguous after a network send. */
export function classifyLiveAddReply(raw: unknown): LiveDispatchDecision {
  const c = classifySmmAddResponse(raw)
  return c.outcome === "ACCEPTED"
    ? { outcome: "ACCEPTED", orderId: c.upstreamOrderId, retry: false }
    : { outcome: "UNKNOWN", reason: c.reason, retry: false }
}
export function classifyLiveTransportError(): LiveDispatchDecision {
  const c = classifySmmAddTransportFailure()
  return { outcome: "UNKNOWN", reason: c.reason, retry: false }
}
export function canonicalLiveProviderOrderId(id: unknown): string {
  const parsed = canonicalSmmUpstreamOrderId(id)
  if (!parsed) throw new Error("Mã đơn NCC không hợp lệ")
  return parsed
}
/** Constant-time comparison, fail closed for unset or weak cron secrets. */
export function validLiveWorkerToken(header: string | null, configured?: string): boolean {
  if (!configured || configured.length < 32 || configured.length > 512 || !header ||
      !/^Bearer [A-Za-z0-9_\-\.]{32,512}$/.test(header)) return false
  const token = header.slice(7)
  const left = Buffer.from(token)
  const right = Buffer.from(configured)
  return left.length === right.length && timingSafeEqual(left, right)
}

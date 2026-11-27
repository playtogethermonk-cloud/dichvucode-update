/** P45.5: conservative, deterministic interpretation of an SMMv2 aftercare WRITE.
 * Provider errors, timeout and unusual responses do not prove no supplier action.
 * Callers must NEVER automatically replay such attempts or change customer money.
 */
import { createHash } from "node:crypto"
import type { SmmAftercareKind } from "./aftercare"

export type LiveAftercareOutcome =
  | { outcome: "ACKNOWLEDGED"; supplierTicket: string; retry: false }
  | { outcome: "UNKNOWN"; retry: false }

export function classifyLiveAftercareReply(kind: SmmAftercareKind, raw: unknown): LiveAftercareOutcome {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { outcome: "UNKNOWN", retry: false }
  const response = raw as Record<string, unknown>
  // An error field, including an empty one, cannot coexist with a trusted acceptance.
  if (Object.hasOwn(response, "error")) return { outcome: "UNKNOWN", retry: false }
  const key = kind === "CANCEL" ? "cancel" : "refill"
  const candidate = response[key]
  const id = typeof candidate === "number" && Number.isSafeInteger(candidate) && candidate > 0
    ? String(candidate)
    : typeof candidate === "string" && /^[1-9][0-9]{0,99}$/.test(candidate) ? candidate : null
  if (!id) return { outcome: "UNKNOWN", retry: false }
  return { outcome: "ACKNOWLEDGED", supplierTicket: id, retry: false }
}

/** Binding prevents approving an outbox for a different order/provider/request. */
export function liveAftercarePayloadHash(input: {
  requestId: string; orderId: string; userId: string; providerId: string;
  kind: SmmAftercareKind; upstreamOrderId: string
}): string {
  const ids = [input.requestId, input.orderId, input.userId, input.providerId]
  if (ids.some(id => !/^[a-f0-9]{24}$/i.test(id)) ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(input.upstreamOrderId) ||
      !["CANCEL", "REFILL"].includes(input.kind)) {
    throw new Error("Thông tin NCC/hậu mãi không hợp lệ")
  }
  return createHash("sha256").update(JSON.stringify([
    ...ids.map(id => id.toLowerCase()), input.kind, input.upstreamOrderId,
  ])).digest("hex")
}

export function liveAftercareConfigured(input: {
  nodeEnv?: string; mode?: string; checkout?: string; send?: string;
  aftercare?: string; workerSecret?: string; allowlist?: string
}): boolean {
  return input.nodeEnv === "production" && input.mode === "live" &&
    input.checkout === "true" && input.send === "true" && input.aftercare === "true" &&
    Boolean(input.allowlist?.trim()) &&
    Boolean(input.workerSecret && /^[A-Za-z0-9_.-]{32,512}$/.test(input.workerSecret))
}

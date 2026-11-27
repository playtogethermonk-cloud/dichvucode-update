/**
 * Provider status is OBSERVATION only. It is not proof that VNHOST has charged,
 * delivered, cancelled or refunded an order. Never feed it straight into the wallet.
 */
import { createHash } from "node:crypto"

export type SmmUpstreamStatus =
  | "PENDING" | "PROCESSING" | "COMPLETED" | "PARTIAL" | "CANCELED" | "FAILED" | "UNKNOWN"

export type SmmObservation = {
  upstreamStatus: SmmUpstreamStatus
  startCount: number | null
  remains: number | null
  charge: string | null
  currency: string | null
}

export type SmmReviewDecision = "TRACK" | "REVIEW" | "MATCHED"

export function normalizeSmmUpstreamStatus(raw: unknown): SmmUpstreamStatus {
  if (typeof raw !== "string" || raw.length > 80) return "UNKNOWN"
  const normalized = raw.trim().toLowerCase().replace(/[_\-\s]+/g, " ")
  if (normalized === "pending" || normalized === "awaiting" || normalized === "queued") return "PENDING"
  if (["in progress", "inprogress", "processing", "active", "running"].includes(normalized)) return "PROCESSING"
  if (["completed", "complete", "success", "finished"].includes(normalized)) return "COMPLETED"
  if (["partial", "partially completed"].includes(normalized)) return "PARTIAL"
  if (["canceled", "cancelled"].includes(normalized)) return "CANCELED"
  if (["failed", "fail", "error", "rejected"].includes(normalized)) return "FAILED"
  return "UNKNOWN"
}

function safeCount(raw: unknown): number | null {
  if (raw == null || raw === "") return null
  if (typeof raw !== "number" && typeof raw !== "string") return null
  const str = String(raw).trim()
  if (!/^(0|[1-9][0-9]{0,9})$/.test(str)) return null
  const n = Number(str)
  return Number.isSafeInteger(n) && n <= 1_000_000_000 ? n : null
}

/** Strictly allowlist response fields. Never store raw provider JSON or error text. */
export function parseSmmUpstreamObservation(raw: unknown): SmmObservation {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Phản hồi trạng thái NCC không hợp lệ")
  const input = raw as Record<string, unknown>
  if (input.error !== undefined && input.error !== null && input.error !== "") {
    throw new Error("NCC từ chối yêu cầu đọc trạng thái")
  }
  const charge = typeof input.charge === "string" || typeof input.charge === "number"
    ? String(input.charge).trim() : ""
  const safeCharge = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$/.test(charge) ? charge : null
  const currency = typeof input.currency === "string" && /^[a-zA-Z]{3}$/.test(input.currency)
    ? input.currency.toUpperCase() : null
  return {
    upstreamStatus: normalizeSmmUpstreamStatus(input.status),
    startCount: safeCount(input.start_count),
    remains: safeCount(input.remains),
    charge: safeCharge,
    currency,
  }
}

/** Fingerprint the allowed fields, so a repeated poll won't create identical events. */
export function smmObservationFingerprint(orderId: string, observation: SmmObservation, internalStatus = ""): string {
  if (!/^[0-9a-f]{24}$/i.test(orderId)) throw new Error("Mã đơn không hợp lệ")
  return createHash("sha256").update(JSON.stringify([
    orderId.toLowerCase(), observation.upstreamStatus, observation.startCount,
    observation.remains, observation.charge, observation.currency, internalStatus,
  ])).digest("hex")
}

/** A terminal mismatch requires a human-reviewed financial reconciliation. */
export function smmStatusReview(internalStatus: string, upstreamStatus: SmmUpstreamStatus): SmmReviewDecision {
  if (upstreamStatus === "UNKNOWN" || upstreamStatus === "FAILED") return "REVIEW"
  const terminal = ["COMPLETED", "PARTIAL", "CANCELED", "REJECTED"]
  if (terminal.includes(internalStatus)) {
    return internalStatus === upstreamStatus ? "MATCHED" : "REVIEW"
  }
  if (["COMPLETED", "PARTIAL", "CANCELED"].includes(upstreamStatus)) return "REVIEW"
  return "TRACK"
}

export function smmStatusPollEnabled(config: {
  mode?: string
  flag?: string
  checkout?: string
}): boolean {
  // Gate is independent from existing checkout controls. Reads only, never disburses money.
  return config.mode === "live" && config.flag === "true" && config.checkout === "false"
}

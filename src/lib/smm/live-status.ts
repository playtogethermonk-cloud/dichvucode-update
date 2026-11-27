/**
 * P45.2: the production status reader is independent from the historical
 * checkout=false observer. This gate permits READS while real orders run.
 * It does not authorize any provider writes, wallet writes or order settlement.
 */
import { validLiveWorkerToken } from "./live-dispatch"
import { smmNextStatusPoll, smmStatusPollFailureSchedule } from "./status-scheduler"
import { smmStatusReview, type SmmUpstreamStatus } from "./provider-status"

export const LIVE_STATUS_BATCH_LIMIT = 5
export const LIVE_STATUS_LEASE_MS = 60_000
export const LIVE_STATUS_POLL_MIN_INTERVAL_MS = 5 * 60_000

export function liveStatusReadEnabled(input: {
  nodeEnv?: string; mode?: string; checkout?: string; send?: string
  enabled?: string; allowlist?: string; secret?: string
}): boolean {
  return input.nodeEnv === "production" && input.mode === "live" &&
    input.checkout === "true" && input.send === "true" && input.enabled === "true" &&
    Boolean(input.allowlist?.trim()) &&
    Boolean(input.secret && /^[A-Za-z0-9_.-]{32,512}$/.test(input.secret))
}

export function liveStatusWorkerAuthorized(header: string | null, secret?: string): boolean {
  return validLiveWorkerToken(header, secret)
}

export function liveStatusReadPlan(internalStatus: string, upstream: SmmUpstreamStatus, now: Date) {
  if (!Number.isFinite(now.getTime())) throw new Error("Mốc thời gian quan sát không hợp lệ")
  const decision = smmStatusReview(internalStatus, upstream)
  return { decision, ...smmNextStatusPoll({ decision, now }), walletChanged: false as const,
    canonicalOrderChanged: false as const }
}

export { smmStatusPollFailureSchedule }

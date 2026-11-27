/**
 * Pure, deny-by-default boundaries for the SMM status-only scheduler.
 * The scheduler never creates provider orders or performs financial settlement.
 */
import { createHash, timingSafeEqual } from "node:crypto"
import type { SmmReviewDecision } from "./provider-status"

export const SMM_SCHEDULED_POLL_BATCH_LIMIT = 5
export const SMM_SCHEDULED_POLL_MIN_INTERVAL_MS = 5 * 60_000
export const SMM_SCHEDULED_POLL_MAX_BACKOFF_MS = 60 * 60_000

export function smmStatusSchedulerEnabled(input: {
  mode?: string
  reconciliation?: string
  checkout?: string
  scheduler?: string
}): boolean {
  return input.mode === "live" && input.reconciliation === "true" &&
    input.checkout === "false" && input.scheduler === "true"
}

/** Require a distinct high-entropy cron secret; do not reuse customer API keys. */
export function smmSchedulerBearerAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 32 || secret.length > 512 || /\s/.test(secret)) return false
  const match = /^Bearer ([^\s]{32,512})$/.exec(header ?? "")
  if (!match) return false
  const a = createHash("sha256").update(match[1]).digest()
  const b = createHash("sha256").update(secret).digest()
  return timingSafeEqual(a, b)
}

/** A REVIEW outcome pauses automated polling pending a human decision. */
export function smmNextStatusPoll(input: {
  decision: SmmReviewDecision
  now: Date
}): { nextProviderPollAt: Date | null; pollPausedForReview: boolean } {
  if (!Number.isFinite(input.now.getTime())) throw new Error("Mốc thời gian không hợp lệ")
  if (input.decision === "REVIEW") return { nextProviderPollAt: null, pollPausedForReview: true }
  if (input.decision === "MATCHED") return { nextProviderPollAt: null, pollPausedForReview: false }
  return {
    nextProviderPollAt: new Date(input.now.getTime() + SMM_SCHEDULED_POLL_MIN_INTERVAL_MS),
    pollPausedForReview: false,
  }
}

/** A capped exponential backoff prevents hammering a provider during an outage. */
export function smmStatusPollFailureSchedule(failureCount: number, now: Date): {
  nextProviderPollAt: Date
  pollFailureCount: number
} {
  if (!Number.isFinite(now.getTime())) throw new Error("Mốc thời gian không hợp lệ")
  const attempts = Number.isSafeInteger(failureCount) && failureCount >= 0 ? Math.min(failureCount + 1, 20) : 1
  const delay = Math.min(60_000 * 2 ** (attempts - 1), SMM_SCHEDULED_POLL_MAX_BACKOFF_MS)
  return { nextProviderPollAt: new Date(now.getTime() + delay), pollFailureCount: attempts }
}

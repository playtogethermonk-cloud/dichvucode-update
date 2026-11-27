/** Pure one-shot staging worker rules. No provider transport or public route. */
import { smmDispatchQaAllowed } from "./dispatch-qa"

export type SmmQaWorkerState = "PENDING" | "CLAIMED" | "DONE" | "REVIEW_REQUIRED"
export const SMM_QA_WORKER_STALE_MS = 10 * 60 * 1000

export function smmQaWorkerAllowed(config: Parameters<typeof smmDispatchQaAllowed>[0] & {
  workerFlag?: string
  workerAck?: string
}): boolean {
  return smmDispatchQaAllowed(config) &&
    config.workerFlag === "STAGING_ONLY_I_ACCEPT" &&
    config.workerAck === "STAGING_P27_WRITES_ARE_OK"
}

export function smmQaWorkerMayClaim(input: {
  qaSandbox: boolean
  orderStatus: string
  attemptPhase: string
  workerState: SmmQaWorkerState
  supplierRequestSent: boolean
  hasUpstreamId: boolean
  pollPausedForReview: boolean
}): boolean {
  return input.qaSandbox === true && input.orderStatus === "SUBMITTING" &&
    input.attemptPhase === "PREPARED" && input.workerState === "PENDING" &&
    input.supplierRequestSent === false && !input.hasUpstreamId &&
    input.pollPausedForReview === true
}

/** A claim is never automatically retried, including if the crash occurred before network I/O. */
export function smmQaWorkerMayRecover(input: {
  workerState: SmmQaWorkerState
  attemptPhase: string
  orderStatus: string
  claimedAt?: Date | null
  now: Date
}): boolean {
  return input.workerState === "CLAIMED" && input.attemptPhase === "PREPARED" &&
    input.orderStatus === "SUBMITTING" && input.claimedAt instanceof Date &&
    Number.isFinite(input.claimedAt.getTime()) && Number.isFinite(input.now.getTime()) &&
    input.now.getTime() - input.claimedAt.getTime() >= SMM_QA_WORKER_STALE_MS
}

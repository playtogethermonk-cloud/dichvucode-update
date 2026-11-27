/**
 * P34: Read-only policy for quarantining a stale, ONE-SHOT synthetic worker claim.
 * No wallet, MongoDB or supplier access. UNKNOWN requires two-admin review.
 * A claim is never put back in PENDING, even if the worker crashed before I/O.
 */
import { smmQaWorkerMayRecover, SMM_QA_WORKER_STALE_MS } from "./dispatch-worker-qa"
import {
  smmQaDispatchSettlementEvidenceIntact,
  type SmmQaDispatchEvidence,
} from "./dispatch-settlement-fence"

export type SmmQaWorkerRecoveryInput = Omit<
  SmmQaDispatchEvidence, "outcome" | "providedWorkerClaimToken"
> & { now: Date }
export type SmmQaRecoveryCode =
  | "NOT_ACTIVE_CLAIM"
  | "INVALID_CLAIM_TIME"
  | "NOT_STALE"
  | "EVIDENCE_MISMATCH"
  | "READY_TO_QUARANTINE"

/** Returns no authority to send/settle/retry an order; only eligibility to isolate it. */
export function smmQaWorkerRecoveryAssessment(input: SmmQaWorkerRecoveryInput): SmmQaRecoveryCode {
  if (input.workerState !== "CLAIMED") return "NOT_ACTIVE_CLAIM"
  const claimedAt = input.workerClaimedAt
  if (!(claimedAt instanceof Date) || !Number.isFinite(claimedAt.getTime()) ||
      !(input.now instanceof Date) || !Number.isFinite(input.now.getTime()) ||
      claimedAt.getTime() > input.now.getTime()) return "INVALID_CLAIM_TIME"
  if (input.now.getTime() - claimedAt.getTime() < SMM_QA_WORKER_STALE_MS) return "NOT_STALE"
  if (!smmQaWorkerMayRecover({
    workerState: "CLAIMED", attemptPhase: input.attemptPhase,
    orderStatus: input.orderStatus, claimedAt, now: input.now,
  })) return "EVIDENCE_MISMATCH"
  return smmQaDispatchSettlementEvidenceIntact({
    ...input,
    outcome: "UNKNOWN",
    providedWorkerClaimToken: input.workerClaimToken ?? undefined,
  }) ? "READY_TO_QUARANTINE" : "EVIDENCE_MISMATCH"
}

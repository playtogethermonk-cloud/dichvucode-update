/**
 * P33: Immutable QA send-intent and wallet evidence fence.
 * Pure validation, used INSIDE the staging settlement transaction before any
 * wallet/order write and again for an idempotent read of an earlier result.
 * This module has no database, network, production checkout, or NCC side effect.
 */
import type { SmmQaDispatchOutcome } from "./dispatch-qa"

export type SmmQaSettlementRow = {
  orderId: string; userId: string; businessKey: string
  kind: string; status: string; amountVnd: number
}
export type SmmQaDispatchEvidence = {
  orderId: string; userId: string; providerId: string
  attemptOrderId: string; attemptUserId: string; attemptProviderId: string
  attemptToken: string; attemptPhase: string; workerState: string
  workerClaimToken?: string | null; workerClaimedAt?: Date | null
  providedWorkerClaimToken?: string
  workerFinalizedAt?: Date | null; resultRecordedAt?: Date | null
  supplierRequestSent: boolean
  orderStatus: string; reservedVnd: number; chargedVnd: number; refundedVnd: number
  qaSandbox: boolean; hasUpstreamId: boolean
  pollPausedForReview: boolean; nextProviderPollAt?: Date | null
  /** Verified using User.exists() in the SAME MongoDB snapshot transaction. */
  walletReservationMatches: boolean
  reserveRows: readonly SmmQaSettlementRow[]
  settlementRows: readonly SmmQaSettlementRow[]
  outcome: SmmQaDispatchOutcome
}

const oid = (v: string) => /^[0-9a-f]{24}$/i.test(v)
const uuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)
const date = (d: Date | null | undefined): d is Date =>
  d instanceof Date && Number.isFinite(d.getTime())

/** Any unexpected extra row, foreign owner, uncommitted journal, or wrong business key DENIES. */
function moneyRowsIntact(input: SmmQaDispatchEvidence): boolean {
  if (input.reserveRows.length !== 1) return false
  const all = [...input.reserveRows, ...input.settlementRows]
  return all.every(r => {
    const suffix = r.kind === "REFUND" ? "REFUND:terminal" : r.kind
    return ["RESERVE", "CAPTURE", "RELEASE", "REFUND"].includes(r.kind) &&
      r.orderId === input.orderId && r.userId === input.userId &&
      r.businessKey === `smm:${input.orderId}:${suffix}` &&
      r.status === "APPLIED" && Number.isSafeInteger(r.amountVnd) && r.amountVnd > 0
  }) && input.reserveRows[0].kind === "RESERVE" &&
    input.reserveRows[0].amountVnd === input.reservedVnd
}

/** A successful re-read MUST prove the original financial outcome, not just matching status text. */
export function smmQaDispatchSettlementEvidenceIntact(i: SmmQaDispatchEvidence): boolean {
  if (!oid(i.orderId) || !oid(i.userId) || !oid(i.providerId) ||
      i.attemptOrderId !== i.orderId || i.attemptUserId !== i.userId ||
      i.attemptProviderId !== i.providerId || !uuid(i.attemptToken) ||
      i.supplierRequestSent !== false || i.qaSandbox !== true ||
      i.hasUpstreamId || i.pollPausedForReview !== true || i.nextProviderPollAt != null ||
      !i.walletReservationMatches || !Number.isSafeInteger(i.reservedVnd) || i.reservedVnd <= 0 ||
      !Number.isSafeInteger(i.chargedVnd) || !Number.isSafeInteger(i.refundedVnd) ||
      i.chargedVnd < 0 || i.refundedVnd < 0 || i.refundedVnd > i.chargedVnd ||
      !moneyRowsIntact(i)) return false

  const claimed = i.workerClaimToken != null
  if (claimed) {
    if (!uuid(i.workerClaimToken!) || !date(i.workerClaimedAt)) return false
  } else if (i.workerClaimedAt != null) return false

  if (i.attemptPhase === "PREPARED") {
    // Fresh settlement: the held amount and one immutable RESERVE are untouched.
    if (i.orderStatus !== "SUBMITTING" || i.chargedVnd !== 0 || i.refundedVnd !== 0 ||
        i.settlementRows.length !== 0 || i.workerFinalizedAt != null ||
        i.resultRecordedAt != null) return false
    if (i.workerState === "PENDING") {
      return !claimed && i.providedWorkerClaimToken == null
    }
    return i.workerState === "CLAIMED" && claimed &&
      i.providedWorkerClaimToken === i.workerClaimToken
  }

  // Terminal state must have durable completion evidence before idempotent return.
  if (i.attemptPhase !== i.outcome || !date(i.resultRecordedAt) ||
      !date(i.workerFinalizedAt) ||
      // Finalized and recorded fields are written by consecutive Date() calls;
      // neither has a contractual ordering, but a large skew is corrupt evidence.
      Math.abs(i.resultRecordedAt.getTime() - i.workerFinalizedAt.getTime()) > 30_000 ||
      (claimed && (i.workerClaimedAt!.getTime() > i.resultRecordedAt.getTime() ||
                   i.workerClaimedAt!.getTime() > i.workerFinalizedAt.getTime())) ||
      i.providedWorkerClaimToken != null) return false
  if (i.outcome === "UNKNOWN") {
    return i.workerState === "REVIEW_REQUIRED" && i.orderStatus === "UNKNOWN_UPSTREAM" &&
      i.chargedVnd === 0 && i.refundedVnd === 0 && i.settlementRows.length === 0
  }
  if (i.workerState !== "DONE") return false
  if (i.outcome === "REJECTED") {
    return i.orderStatus === "REJECTED" && i.chargedVnd === 0 && i.refundedVnd === 0 &&
      i.settlementRows.length === 1 && i.settlementRows[0].kind === "RELEASE" &&
      i.settlementRows[0].amountVnd === i.reservedVnd
  }
  if (!["PROCESSING", "COMPLETED", "PARTIAL", "CANCELED"].includes(i.orderStatus) ||
      i.chargedVnd !== i.reservedVnd) return false
  const capture = i.settlementRows.filter(row => row.kind === "CAPTURE")
  const refunds = i.settlementRows.filter(row => row.kind === "REFUND")
  if (capture.length !== 1 || capture[0].amountVnd !== i.reservedVnd ||
      i.settlementRows.length !== 1 + refunds.length || refunds.length > 1) return false
  if (i.orderStatus === "PROCESSING" || i.orderStatus === "COMPLETED") {
    return i.refundedVnd === 0 && refunds.length === 0
  }
  if (i.orderStatus === "PARTIAL") {
    return i.refundedVnd > 0 && i.refundedVnd < i.chargedVnd &&
      refunds.length === 1 && refunds[0].amountVnd === i.refundedVnd
  }
  return i.refundedVnd === i.chargedVnd && refunds.length === 1 &&
    refunds[0].amountVnd === i.refundedVnd
}

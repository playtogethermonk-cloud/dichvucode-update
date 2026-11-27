/**
 * Pure, deny-by-default rules for resolving a QA-only UNKNOWN_UPSTREAM outcome.
 * An UNKNOWN submission is never automatically resent to a supplier.
 */
export type SmmQaReviewDecision = "ACCEPTED" | "REJECTED"

export function smmUnknownReviewQaAllowed(input: { dispatchAllowed: boolean; reviewFlag?: string }): boolean {
  return input.reviewFlag === "STAGING_ONLY_I_ACCEPT" && input.dispatchAllowed === true
}

/** Only synthetic QA fixture references are accepted; real customer/provider evidence is out of scope. */
export function smmValidateUnknownReviewEvidence(decision: string, evidenceRef: string): asserts decision is SmmQaReviewDecision {
  if (decision !== "ACCEPTED" && decision !== "REJECTED") {
    throw new Error("Quyết định QA không hợp lệ")
  }
  if (!/^QA-[A-Z0-9][A-Z0-9_-]{7,63}$/.test(evidenceRef)) {
    throw new Error("Chỉ mã bằng chứng QA giả lập được phép; không lưu dữ liệu NCC hoặc khách hàng")
  }
}

export function smmCanReviewUnknown(input: {
  status: string
  qaSandbox: boolean
  attemptPhase: string
  supplierRequestSent: boolean
  reservedVnd: number
  chargedVnd: number
  refundedVnd: number
  hasUpstreamId: boolean
}): boolean {
  return input.status === "UNKNOWN_UPSTREAM" && input.qaSandbox === true &&
    input.attemptPhase === "UNKNOWN" && input.supplierRequestSent === false &&
    !input.hasUpstreamId && Number.isSafeInteger(input.reservedVnd) &&
    input.reservedVnd > 0 && input.chargedVnd === 0 && input.refundedVnd === 0
}

/**
 * P32: This is a LAST-MILE settlement fence, not merely an audit warning.
 * Evaluate it inside the same snapshot transaction as the two-admin decision.
 * A synthetic timeout can only be resolved if its immutable intent belongs to
 * the held order and its one-shot worker has finished/quarantined the attempt.
 */
export function smmUnknownSettlementEvidenceIntact(input: {
  orderId: string; userId: string; providerId: string
  attemptOrderId: string; attemptUserId: string; attemptProviderId: string
  attemptToken: string; attemptPhase: string; workerState: string
  supplierRequestSent: boolean
  resultRecordedAt?: Date | null; workerFinalizedAt?: Date | null
  workerClaimToken?: string | null; workerClaimedAt?: Date | null
  pollPausedForReview: boolean; nextProviderPollAt?: Date | null
  existingSettlementRows: number
}): boolean {
  const validId = (value: string) => /^[a-f0-9]{24}$/i.test(value)
  const validDate = (value: Date | null | undefined) =>
    value instanceof Date && Number.isFinite(value.getTime())
  if (![input.orderId, input.userId, input.providerId].every(validId) ||
      input.orderId.toLowerCase() !== input.attemptOrderId?.toLowerCase() ||
      input.userId.toLowerCase() !== input.attemptUserId?.toLowerCase() ||
      input.providerId.toLowerCase() !== input.attemptProviderId?.toLowerCase() ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.attemptToken) ||
      input.attemptPhase !== "UNKNOWN" || input.workerState !== "REVIEW_REQUIRED" ||
      input.supplierRequestSent !== false || input.pollPausedForReview !== true ||
      input.nextProviderPollAt != null || input.existingSettlementRows !== 0 ||
      !validDate(input.resultRecordedAt) || !validDate(input.workerFinalizedAt)) return false
  // A claimed worker must have a timestamp, and a manually simulated timeout
  // must not contain a partial, unverifiable claim. Never reset it to PENDING.
  if (input.workerClaimToken) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.workerClaimToken) &&
      validDate(input.workerClaimedAt) &&
      input.workerClaimedAt!.getTime() <= input.workerFinalizedAt!.getTime()
  }
  return input.workerClaimToken == null && input.workerClaimedAt == null
}

/** Repeating an approved decision only confirms existing money evidence. */
export function smmUnknownPriorSettlementIntact(input: {
  decision: SmmQaReviewDecision; orderId: string; userId: string; providerId: string
  attemptOrderId: string; attemptUserId: string; attemptProviderId: string
  attemptPhase: string; workerState: string; supplierRequestSent: boolean
  journalOrderId?: string; journalUserId?: string; journalKey?: string
  journalKind?: string; journalStatus?: string; journalAmount?: number
  reservedVnd: number; captureOrReleaseRows: number
}): boolean {
  const expectedKind = input.decision === "ACCEPTED" ? "CAPTURE" : "RELEASE"
  return input.attemptOrderId === input.orderId &&
    input.attemptUserId === input.userId && input.attemptProviderId === input.providerId &&
    input.attemptPhase === input.decision && input.workerState === "DONE" &&
    input.supplierRequestSent === false &&
    input.journalOrderId === input.orderId && input.journalUserId === input.userId &&
    input.journalKey === `smm:${input.orderId}:${expectedKind}` &&
    input.journalKind === expectedKind && input.journalStatus === "APPLIED" &&
    input.captureOrReleaseRows === 1 &&
    Number.isSafeInteger(input.reservedVnd) && input.reservedVnd > 0 &&
    input.journalAmount === input.reservedVnd
}

export function smmCanApproveUnknownReview(input: {
  proposerId: string
  approverId: string
  state: string
  savedDecision: string
  confirmedDecision: string
  savedEvidenceRef: string
  confirmedEvidenceRef: string
}): boolean {
  return /^[a-f0-9]{24}$/i.test(input.proposerId) && /^[a-f0-9]{24}$/i.test(input.approverId) &&
    input.proposerId.toLowerCase() !== input.approverId.toLowerCase() &&
    input.state === "PENDING" && input.savedDecision === input.confirmedDecision &&
    input.savedEvidenceRef === input.confirmedEvidenceRef
}

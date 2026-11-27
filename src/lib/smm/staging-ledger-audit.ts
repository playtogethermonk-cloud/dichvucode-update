/** Pure SMM sandbox ledger invariant checker; data is read elsewhere, never changed here. */
export type QaAuditOrder = {
  status: string
  reservedVnd: number
  chargedVnd: number
  refundedVnd: number
  qaSandbox: boolean
}
export type QaAuditId = string | { toString(): string }
export type QaAuditOp = {
  kind: string; amountVnd: number; status: string
  /** Mandatory for a database-backed audit (older pure fixtures may omit these). */
  orderId?: QaAuditId; userId?: QaAuditId; businessKey?: string
}
export type QaAuditIdentity = { orderId: string; userId: string; providerId?: string }
export type QaAuditReservation = { amount: number; status: string } | null
export type QaAuditDispatch = {
  phase: string
  supplierRequestSent: boolean
  workerState?: "PENDING" | "CLAIMED" | "DONE" | "REVIEW_REQUIRED"
  workerClaimToken?: string | null
  workerClaimedAt?: Date | null
  attemptToken?: string
  orderId?: QaAuditId; userId?: QaAuditId; providerId?: QaAuditId
} | null
export type QaAuditReview = {
  state: string; decision: string; attemptToken?: string
  proposedBy?: QaAuditId; approvedBy?: QaAuditId | null; orderId?: QaAuditId
} | null

/** An empty error list means operation journal matches the order and wallet reservation. */
export function auditSmmQaLedger(
  order: QaAuditOrder, operations: readonly QaAuditOp[], reservation: QaAuditReservation,
  attempt: QaAuditDispatch = null, review: QaAuditReview = null,
  /** Fail-closed row ownership verification for MongoDB staging auditors. */
  identity?: QaAuditIdentity
): string[] {
  const errors: string[] = []
  const issue = (code: string) => errors.push(code)
  if (!order.qaSandbox) issue("NOT_QA_ORDER")
  if (identity && (!/^[a-f0-9]{24}$/i.test(identity.orderId) ||
      !/^[a-f0-9]{24}$/i.test(identity.userId))) issue("INVALID_AUDIT_IDENTITY")
  const { reservedVnd: reserved, chargedVnd: charged, refundedVnd: refunded } = order
  if (![reserved, charged, refunded].every(x => Number.isSafeInteger(x) && x >= 0) || reserved === 0 ||
    charged > reserved || refunded > charged) issue("INVALID_AMOUNTS")
  const byKind = new Map<string, QaAuditOp[]>()
  for (const op of operations) {
    if (!byKind.has(op.kind)) byKind.set(op.kind, [])
    byKind.get(op.kind)?.push(op)
    if (op.status !== "APPLIED" || !Number.isSafeInteger(op.amountVnd) || op.amountVnd < 1) issue("INVALID_JOURNAL_ROW")
    if (identity) {
      if (String(op.orderId) !== identity.orderId) issue("JOURNAL_ORDER_OWNER_MISMATCH")
      if (String(op.userId) !== identity.userId) issue("JOURNAL_USER_OWNER_MISMATCH")
      // The one terminal QA refund key is different from ordinary action keys.
      // Reject absent keys, foreign keys, and same-kind rows with a wrong suffix.
      const expectedKey = `smm:${identity.orderId}:${op.kind === "REFUND" ? "REFUND:terminal" : op.kind}`
      if (op.businessKey !== expectedKey) issue("JOURNAL_BUSINESS_KEY_MISMATCH")
    }
  }
  function one(kind: string, amount: number, shouldExist: boolean) {
    const rows = byKind.get(kind) || []
    if (shouldExist ? rows.length !== 1 || rows[0].amountVnd !== amount : rows.length !== 0) issue(`JOURNAL_${kind}`)
  }
  one("RESERVE", reserved, true)
  // Legacy VNHOST wallet may prune old terminal reservations. Active holds must remain;
  // terminal journal rows are durable and remain the source of truth after pruning.
  if (reservation && reservation.amount !== reserved) issue("RESERVATION_AMOUNT")
  const pendingHold = ["RESERVED", "SUBMITTING", "UNKNOWN_UPSTREAM"].includes(order.status)
  if (!reservation && pendingHold) issue("MISSING_ACTIVE_RESERVATION")
  const hasStatus = (expected: string) => reservation ? reservation.status === expected : !pendingHold
  if (Array.from(byKind.keys()).some(k => !["RESERVE", "CAPTURE", "RELEASE", "REFUND"].includes(k))) issue("JOURNAL_UNKNOWN_KIND")
  switch (order.status) {
    case "RESERVED":
    case "SUBMITTING":
    case "UNKNOWN_UPSTREAM":
      if (charged !== 0 || refunded !== 0 || !hasStatus("reserved")) issue("RESERVED_MISMATCH")
      one("CAPTURE", 0, false); one("RELEASE", 0, false); one("REFUND", 0, false)
      break
    case "PROCESSING":
    case "COMPLETED":
      if (charged !== reserved || refunded !== 0 || !hasStatus("consumed")) issue("CAPTURED_MISMATCH")
      one("CAPTURE", reserved, true); one("RELEASE", 0, false); one("REFUND", 0, false)
      break
    case "PARTIAL":
      if (charged !== reserved || refunded <= 0 || refunded >= charged || !hasStatus("consumed")) issue("PARTIAL_MISMATCH")
      one("CAPTURE", reserved, true); one("RELEASE", 0, false); one("REFUND", refunded, true)
      break
    case "REJECTED":
      if (charged !== 0 || refunded !== 0 || !hasStatus("released")) issue("REJECTED_MISMATCH")
      one("CAPTURE", 0, false); one("RELEASE", reserved, true); one("REFUND", 0, false)
      break
    case "CANCELED":
      if (charged === 0) {
        if (refunded !== 0 || !hasStatus("released")) issue("RELEASED_MISMATCH")
        one("CAPTURE", 0, false); one("RELEASE", reserved, true); one("REFUND", 0, false)
      } else {
        if (charged !== reserved || refunded !== reserved || !hasStatus("consumed")) issue("REFUNDED_MISMATCH")
        one("CAPTURE", reserved, true); one("RELEASE", 0, false); one("REFUND", reserved, true)
      }
      break
    default: issue("UNSUPPORTED_QA_STATUS")
  }
  // Match the one-shot dispatch journal to the money lifecycle. It is never
  // safe to infer acceptance from a timeout/UNKNOWN without human review.
  const expectedPhase: Record<string, string> = {
    SUBMITTING: "PREPARED", UNKNOWN_UPSTREAM: "UNKNOWN", REJECTED: "REJECTED",
  }
  const phase = expectedPhase[order.status]
  if (phase && (!attempt || attempt.phase !== phase)) issue("DISPATCH_PHASE_MISMATCH")
  if (attempt) {
    if (identity) {
      if (String(attempt.orderId) !== identity.orderId || String(attempt.userId) !== identity.userId ||
        (identity.providerId && String(attempt.providerId) !== identity.providerId)) {
        issue("DISPATCH_OWNER_MISMATCH")
      }
    }
    // Staging send-intents must never have caused supplier HTTP side effects.
    if (attempt.supplierRequestSent !== false) issue("UNSAFE_SUPPLIER_SIDE_EFFECT")
    // P27 worker claims are immutable; flag inconsistent state even when the
    // money journal still balances. Historical pre-P27 attempts omit workerState.
    if (attempt.workerState !== undefined) {
      switch (attempt.workerState) {
        case "PENDING":
          if (attempt.phase !== "PREPARED" || order.status !== "SUBMITTING" ||
              attempt.workerClaimToken) issue("WORKER_PENDING_MISMATCH")
          break
        case "CLAIMED":
          if (attempt.phase !== "PREPARED" || order.status !== "SUBMITTING" ||
              !attempt.workerClaimToken || !(attempt.workerClaimedAt instanceof Date)) {
            issue("WORKER_CLAIM_MISMATCH")
          }
          break
        case "REVIEW_REQUIRED":
          if (attempt.phase !== "UNKNOWN" || order.status !== "UNKNOWN_UPSTREAM") {
            issue("WORKER_REVIEW_MISMATCH")
          }
          break
        case "DONE":
          if (!["ACCEPTED", "REJECTED"].includes(attempt.phase) ||
              ["SUBMITTING", "UNKNOWN_UPSTREAM"].includes(order.status)) issue("WORKER_DONE_MISMATCH")
          break
        default: issue("WORKER_STATE_INVALID")
      }
    }
    if (order.status === "RESERVED") issue("UNEXPECTED_DISPATCH_ATTEMPT")
    if (["PROCESSING", "PARTIAL", "COMPLETED", "CANCELED"].includes(order.status) &&
      attempt.phase !== "ACCEPTED") issue("DISPATCH_PHASE_MISMATCH")
  }
  if (review) {
    if (identity) {
      if (String(review.orderId) !== identity.orderId) issue("REVIEW_ORDER_MISMATCH")
      // A real staging review must belong to this exact immutable send-intent.
      if (!attempt?.attemptToken || review.attemptToken !== attempt.attemptToken) {
        issue("REVIEW_ATTEMPT_TOKEN_MISMATCH")
      }
      if (!review.proposedBy || !/^[a-f0-9]{24}$/i.test(String(review.proposedBy))) {
        issue("REVIEW_PROPOSER_MISSING")
      }
      if (review.state === "APPROVED" && (!review.approvedBy ||
        String(review.approvedBy) === String(review.proposedBy) || !/^[a-f0-9]{24}$/i.test(String(review.approvedBy)))) {
        issue("REVIEW_TWO_ADMIN_MISMATCH")
      }
      if (review.state === "PENDING" && review.approvedBy) issue("REVIEW_PENDING_HAS_APPROVER")
    }
    if (review.state === "PENDING") {
      if (order.status !== "UNKNOWN_UPSTREAM" || !attempt || attempt.phase !== "UNKNOWN") {
        issue("REVIEW_PENDING_MISMATCH")
      }
    } else if (review.state === "APPROVED") {
      const expected = review.decision === "ACCEPTED" ? "ACCEPTED" : review.decision === "REJECTED" ? "REJECTED" : "INVALID"
      if (!attempt || attempt.phase !== expected ||
        (expected === "ACCEPTED" && !["PROCESSING", "PARTIAL", "COMPLETED", "CANCELED"].includes(order.status)) ||
        (expected === "REJECTED" && order.status !== "REJECTED")) issue("REVIEW_APPROVED_MISMATCH")
    } else issue("REVIEW_STATE_INVALID")
  }
  return [...new Set(errors)]
}

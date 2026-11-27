/**
 * P29: deterministic, READ-ONLY consistency audit of P28 synthetic aftercare.
 * These checks NEVER decide whether an upstream cancellation/refill completed.
 * An ACK is only a receipt acknowledgment, never grounds for a refund.
 */
export type SmmAftercareAuditAttempt = {
  orderId: string; userId: string; providerId: string; kind: string
  attemptToken: string; phase: string; supplierRequestSent: boolean
  resultRecordedAt?: Date | null; reference?: string | null
}
export type SmmAftercareAuditOrder = {
  id: string; userId: string; providerId: string; qaSandbox: boolean
  status: string; upstreamOrderId?: string | null
  reservedVnd: number; chargedVnd: number; refundedVnd: number
}
export type SmmAftercareAuditDispatch = {
  orderId: string; userId: string; providerId: string
  phase: string; supplierRequestSent: boolean
}
export type SmmAftercareAuditOperation = {
  businessKey: string; kind: string; status: string; amountVnd: number
  orderId: string; userId: string
}

/** Stable machine-readable issue codes; no user data or provider payloads in errors. */
export function auditSmmQaAftercare(input: {
  attempt: SmmAftercareAuditAttempt
  order: SmmAftercareAuditOrder | null
  dispatch: SmmAftercareAuditDispatch | null
  operations: readonly SmmAftercareAuditOperation[]
}): string[] {
  const { attempt: a, order: o, dispatch: d, operations } = input
  const errors = new Set<string>()
  const issue = (code: string) => { errors.add(code) }
  const positive = (value: number) => Number.isSafeInteger(value) && value > 0

  if (a.kind !== "CANCEL" && a.kind !== "REFILL") issue("INVALID_KIND")
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.attemptToken)) {
    issue("INVALID_ATTEMPT_TOKEN")
  }
  if (a.supplierRequestSent !== false) issue("AFTERCARE_SUPPLIER_SEND_UNSAFE")
  if (!["PREPARED", "ACCEPTED", "REJECTED_BEFORE_SEND", "UNKNOWN"].includes(a.phase)) {
    issue("INVALID_AFTERCARE_PHASE")
  }
  const hasResultDate = a.resultRecordedAt instanceof Date && Number.isFinite(a.resultRecordedAt.getTime())
  if (a.phase === "PREPARED") {
    if (a.resultRecordedAt != null || a.reference != null) issue("PREPARED_WITH_RESULT")
  } else if (!hasResultDate) issue("MISSING_RESULT_TIME")

  const reference = a.reference ?? null
  if (a.phase === "ACCEPTED" && a.kind === "REFILL") {
    if (typeof reference !== "string" || !/^[1-9][0-9]{0,19}$/.test(reference)) issue("INVALID_REFILL_REFERENCE")
  } else if (reference !== null) issue("UNEXPECTED_REFERENCE")

  if (!o) issue("MISSING_QA_ORDER")
  else {
    if (o.id !== a.orderId || o.userId !== a.userId || o.providerId !== a.providerId) issue("ORDER_OWNER_MISMATCH")
    if (o.qaSandbox !== true || Boolean(o.upstreamOrderId)) issue("ORDER_NOT_ISOLATED_QA")
    if (!positive(o.reservedVnd) || o.chargedVnd !== o.reservedVnd ||
      !Number.isSafeInteger(o.refundedVnd) || o.refundedVnd < 0 || o.refundedVnd > o.chargedVnd) {
      issue("INVALID_CAPTURED_AMOUNTS")
    }
    // Changes to the order after the synthetic intent require human investigation;
    // they must never trigger a financial action in this auditor.
    if (a.kind === "CANCEL" && o.status !== "PROCESSING" ||
      a.kind === "REFILL" && !["COMPLETED", "PARTIAL"].includes(o.status)) {
      issue("ORDER_STATUS_REVIEW_REQUIRED")
    }
  }
  if (!d) issue("MISSING_QA_DISPATCH")
  else {
    if (d.orderId !== a.orderId || d.userId !== a.userId || d.providerId !== a.providerId) {
      issue("DISPATCH_OWNER_MISMATCH")
    }
    if (d.phase !== "ACCEPTED" || d.supplierRequestSent !== false) issue("DISPATCH_NOT_SYNTHETIC_ACCEPTED")
  }
  const captures = operations.filter(row => row.kind === "CAPTURE")
  if (captures.length !== 1) issue("CAPTURE_ROW_COUNT")
  if (o && captures.length === 1) {
    const row = captures[0]
    if (row.orderId !== a.orderId || row.userId !== a.userId ||
      row.businessKey !== `smm:${a.orderId}:CAPTURE` || row.status !== "APPLIED" ||
      !positive(row.amountVnd) || row.amountVnd !== o.chargedVnd) issue("CAPTURE_MISMATCH")
  }
  if (operations.some(row => row.orderId !== a.orderId || row.userId !== a.userId)) {
    issue("JOURNAL_OWNER_MISMATCH")
  }
  return [...errors].sort()
}

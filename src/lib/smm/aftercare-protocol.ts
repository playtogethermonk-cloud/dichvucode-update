/** P28: strict, side-effect-free AFTERCARE response handling.
 * An accepted request is NOT proof that a cancellation/refill has completed.
 * Errors after a possible send are UNKNOWN; never infer rejection from HTTP/JSON errors.
 */
export type SmmAftercareAction = "CANCEL" | "REFILL"
export type SmmAftercareResult = "ACCEPTED" | "REJECTED_BEFORE_SEND" | "UNKNOWN"
export type SmmAftercareQaScenario = "ACCEPTED" | "REJECTED_BEFORE_SEND" | "TIMEOUT" | "PANEL_ERROR" | "MALFORMED"

export function smmAftercareQaAllowed(config: {
  nodeEnv?: string; smmMode?: string; checkoutFlag?: string
  financeFlag?: string; dispatchFlag?: string
  stagingDbName?: string; connectedDbName?: string
  aftercareFlag?: string; aftercareAck?: string
}): boolean {
  return config.nodeEnv === "development" && config.smmMode === "mock" &&
    config.checkoutFlag === "false" &&
    config.financeFlag === "STAGING_ONLY_I_ACCEPT" &&
    config.dispatchFlag === "STAGING_ONLY_I_ACCEPT" &&
    config.aftercareFlag === "STAGING_ONLY_I_ACCEPT" &&
    config.aftercareAck === "STAGING_P28_AFTERCARE_WRITES_ARE_OK" &&
    typeof config.stagingDbName === "string" &&
    /(?:^|[_-])(staging|sandbox|test|qa)(?:$|[_-])/i.test(config.stagingDbName) &&
    config.stagingDbName === config.connectedDbName
}

export function canPrepareSmmQaAftercare(input: {
  kind: SmmAftercareAction; qaSandbox: boolean; orderStatus: string
  hasUpstreamId: boolean; supplierRequestSent: boolean; dispatchPhase: string
  canCancel: boolean; canRefill: boolean
  reservedVnd: number; chargedVnd: number; refundedVnd: number
}): boolean {
  if (!input.qaSandbox || input.hasUpstreamId || input.supplierRequestSent ||
    input.dispatchPhase !== "ACCEPTED" ||
    !Number.isSafeInteger(input.reservedVnd) || input.reservedVnd <= 0 ||
    !Number.isSafeInteger(input.chargedVnd) || input.chargedVnd !== input.reservedVnd ||
    !Number.isSafeInteger(input.refundedVnd) || input.refundedVnd < 0 ||
    input.refundedVnd > input.chargedVnd) return false
  if (input.kind === "CANCEL") return input.canCancel && input.orderStatus === "PROCESSING"
  if (input.kind === "REFILL") return input.canRefill &&
    (input.orderStatus === "COMPLETED" || input.orderStatus === "PARTIAL")
  return false
}

/**
 * Only exact known acknowledgment shapes are recognized. Never forward raw NCC JSON
 * or echo provider error strings (may include secrets). This parser cannot certify
 * any downstream action, and is NOT connected to an outbound provider request.
 */
export function parseSmmAftercareAck(kind: SmmAftercareAction, raw: unknown): {
  result: "ACCEPTED" | "UNKNOWN"; reference: string | null
} {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { result: "UNKNOWN", reference: null }
  const record = raw as Record<string, unknown>
  if (record.error !== undefined && record.error !== null && record.error !== "") {
    return { result: "UNKNOWN", reference: null }
  }
  if (kind === "CANCEL") {
    if (record.cancel === 1 || record.cancel === "1" || record.cancel === true) {
      return { result: "ACCEPTED", reference: null }
    }
  } else if (kind === "REFILL") {
    const ref = record.refill
    const normalized = typeof ref === "number" && Number.isSafeInteger(ref) ? String(ref)
      : typeof ref === "string" ? ref.trim() : ""
    if (/^[1-9][0-9]{0,19}$/.test(normalized)) {
      return { result: "ACCEPTED", reference: normalized }
    }
  }
  return { result: "UNKNOWN", reference: null }
}

/** QA-only: PRE-SEND rejection can be proven only because NO request was sent. */
export function syntheticSmmAftercareReply(kind: SmmAftercareAction, scenario: SmmAftercareQaScenario): {
  result: SmmAftercareResult; reference: string | null
} {
  if (scenario === "REJECTED_BEFORE_SEND") return { result: "REJECTED_BEFORE_SEND", reference: null }
  if (scenario === "ACCEPTED") return parseSmmAftercareAck(kind, kind === "CANCEL" ? { cancel: 1 } : { refill: "987654321" })
  if (scenario === "PANEL_ERROR") return parseSmmAftercareAck(kind, { error: "provider refused or timed out" })
  if (scenario === "MALFORMED") return parseSmmAftercareAck(kind, { cancel: [], refill: {} })
  return { result: "UNKNOWN", reference: null }
}

export function reconcileSmmAftercareQaResult(phase: "PREPARED" | SmmAftercareResult, outcome: SmmAftercareResult): {
  phase: SmmAftercareResult; idempotent: boolean; retry: false
} {
  if (phase !== "PREPARED" && phase !== outcome) throw new Error("Kết quả hậu mãi mâu thuẫn; phải đối soát")
  return { phase: outcome, idempotent: phase === outcome, retry: false }
}

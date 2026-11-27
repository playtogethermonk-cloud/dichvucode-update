/**
 * Deterministic, deny-by-default state rules for the SMM submission outbox.
 * No supplier HTTP call, no cron, and no production write path are provided.
 */

export type SmmQaDispatchOutcome = "ACCEPTED" | "REJECTED" | "UNKNOWN"
export type SmmQaDispatchPhase = "PREPARED" | SmmQaDispatchOutcome

export function smmDispatchQaAllowed(config: {
  nodeEnv?: string
  smmMode?: string
  financeFlag?: string
  checkoutFlag?: string
  stagingDbName?: string
  connectedDbName?: string
  dispatchFlag?: string
}): boolean {
  return config.dispatchFlag === "STAGING_ONLY_I_ACCEPT" &&
    config.nodeEnv === "development" && config.smmMode === "mock" &&
    config.financeFlag === "STAGING_ONLY_I_ACCEPT" && config.checkoutFlag === "false" &&
    typeof config.stagingDbName === "string" &&
    /(?:^|[_-])(staging|sandbox|test|qa)(?:$|[_-])/i.test(config.stagingDbName) &&
    config.stagingDbName === config.connectedDbName
}

/** A prepared attempt is a one-shot token. UNKNOWN must never be resent automatically. */
export function smmQaDispatchResult(phase: SmmQaDispatchPhase, outcome: SmmQaDispatchOutcome): {
  orderStatus: "PROCESSING" | "REJECTED" | "UNKNOWN_UPSTREAM"
  retry: false
  idempotent: boolean
} {
  if (phase !== "PREPARED") {
    if (phase !== outcome) throw new Error("Kết quả gửi NCC mâu thuẫn: cần đối soát thủ công")
    return { orderStatus: outcome === "ACCEPTED" ? "PROCESSING" : outcome === "REJECTED" ? "REJECTED" : "UNKNOWN_UPSTREAM", retry: false, idempotent: true }
  }
  return { orderStatus: outcome === "ACCEPTED" ? "PROCESSING" : outcome === "REJECTED" ? "REJECTED" : "UNKNOWN_UPSTREAM", retry: false, idempotent: false }
}

export function smmQaCanPrepareDispatch(input: {
  status: string
  qaSandbox: boolean
  hasUpstreamId: boolean
  reservedVnd: number
  chargedVnd: number
  refundedVnd: number
}): boolean {
  return input.status === "RESERVED" && input.qaSandbox === true && !input.hasUpstreamId &&
    Number.isSafeInteger(input.reservedVnd) && input.reservedVnd > 0 &&
    input.chargedVnd === 0 && input.refundedVnd === 0
}

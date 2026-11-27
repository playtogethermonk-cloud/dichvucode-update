/** Pure eligibility for INTERNAL aftercare requests. Not an upstream API decision. */
export type SmmAftercareKind = "CANCEL" | "REFILL"
export function canRequestSmmAftercare(input: {
  orderStatus: string
  hasUpstreamId: boolean
  qaSandbox: boolean
  kind: SmmAftercareKind
  serviceCanCancel: boolean
  serviceCanRefill: boolean
}): boolean {
  if (input.qaSandbox || !input.hasUpstreamId) return false
  if (input.kind === "CANCEL") return input.serviceCanCancel && input.orderStatus === "PROCESSING"
  return input.serviceCanRefill && ["COMPLETED", "PARTIAL"].includes(input.orderStatus)
}
export function smmAftercareWriteEnabled(mode?: string, flag?: string): boolean {
  return mode === "live" && flag === "true"
}

/**
 * SMMv2 add-order response boundary, independent of transport and of the wallet.
 * An upstream timeout, ambiguous/error response, or broken JSON is NEVER
 * evidence that a submitted order was rejected. No automatic retry is safe.
 */
export type SmmAddClassification =
  | { outcome: "ACCEPTED"; upstreamOrderId: string; mayRetry: false }
  | { outcome: "UNKNOWN"; reason: "PANEL_ERROR" | "AMBIGUOUS_RESPONSE" | "TRANSPORT_FAILURE"; mayRetry: false }

/** Accept only a positive integer upstream ID or a bounded alphanumeric ID. */
export function canonicalSmmUpstreamOrderId(raw: unknown): string | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? String(raw) : null
  }
  if (typeof raw !== "string") return null
  const id = raw.trim()
  if (/^[1-9][0-9]{0,17}$/.test(id)) return id
  if (/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)) return id
  return null
}

/** Do not persist raw provider errors: they may contain tokens, URLs, or PII. */
export function classifySmmAddResponse(raw: unknown): SmmAddClassification {
  const unknown = (reason: "PANEL_ERROR" | "AMBIGUOUS_RESPONSE"): SmmAddClassification =>
    ({ outcome: "UNKNOWN", reason, mayRetry: false })
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return unknown("AMBIGUOUS_RESPONSE")
  const data = raw as Record<string, unknown>
  // Some panels use `error: null` on success; other non-empty errors must win.
  if (data.error !== undefined && data.error !== null && data.error !== "") return unknown("PANEL_ERROR")
  const orderId = canonicalSmmUpstreamOrderId(data.order)
  if (!orderId) return unknown("AMBIGUOUS_RESPONSE")
  return { outcome: "ACCEPTED", upstreamOrderId: orderId, mayRetry: false }
}

/** Network exceptions do not prove that the provider never received `add`. */
export function classifySmmAddTransportFailure(_error?: unknown): SmmAddClassification {
  return { outcome: "UNKNOWN", reason: "TRANSPORT_FAILURE", mayRetry: false }
}

/** Synthetic responses are ONLY for a non-network staging QA scenario. */
export type SmmMockAddScenario = "ACCEPTED" | "PANEL_ERROR" | "MALFORMED" | "TIMEOUT" | "REJECTED_BEFORE_SEND"
export function smmMockAddClassification(scenario: SmmMockAddScenario): SmmAddClassification | { outcome: "REJECTED"; mayRetry: false } {
  switch (scenario) {
    case "ACCEPTED": return classifySmmAddResponse({ order: "QA-SYNTHETIC-ORDER" })
    case "PANEL_ERROR": return classifySmmAddResponse({ error: "synthetic test error" })
    case "MALFORMED": return classifySmmAddResponse({ result: "OK" })
    case "TIMEOUT": return classifySmmAddTransportFailure()
    case "REJECTED_BEFORE_SEND": return { outcome: "REJECTED", mayRetry: false }
  }
}

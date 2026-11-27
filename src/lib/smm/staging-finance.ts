/** Pure, deterministic staging-finance guards; NO production checkout/dispatch API. */
import { createHash } from "node:crypto"

export type SmmQaOutcome = "COMPLETED" | "CANCELED" | "PARTIAL"

export function smmFinanceQaAllowed(config: {
  nodeEnv?: string
  smmMode?: string
  financeFlag?: string
  checkoutFlag?: string
  stagingDbName?: string
  connectedDbName?: string
}): boolean {
  return (
    config.nodeEnv === "development" &&
    config.smmMode === "mock" &&
    config.financeFlag === "STAGING_ONLY_I_ACCEPT" &&
    config.checkoutFlag === "false" &&
    typeof config.stagingDbName === "string" &&
    /(?:^|[_-])(staging|sandbox|test|qa)(?:$|[_-])/i.test(config.stagingDbName) &&
    config.stagingDbName === config.connectedDbName
  )
}

/** Hash intent, not price: retrying after a price change returns the original order. */
function normalizeQaLink(raw: string): string {
  if (!raw || raw.length > 2048 || /[\r\n\t\0]/.test(raw)) throw new Error("Link SMM QA không hợp lệ")
  let url: URL
  try { url = new URL(raw.trim()) } catch { throw new Error("Link SMM QA không hợp lệ") }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "")
  if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443" ||
    !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(hostname) || hostname.split(".").every(x => /^\d+$/.test(x))) {
    throw new Error("Link SMM QA phải là HTTPS hợp lệ")
  }
  url.hash = ""
  return url.toString()
}

export function smmQaRequestFingerprint(input: {
  userId: string
  serviceId: string
  targetLink: string
  quantity: number
}): string {
  if (!/^[a-f0-9]{24}$/i.test(input.userId) || !/^[a-f0-9]{24}$/i.test(input.serviceId) ||
    !Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 1_000_000_000) {
    throw new Error("Yêu cầu QA không hợp lệ")
  }
  return createHash("sha256").update(JSON.stringify([
    input.userId.toLowerCase(), input.serviceId.toLowerCase(),
    normalizeQaLink(input.targetLink), input.quantity,
  ])).digest("hex")
}

export function smmQaTerminalDecision(
  chargedVnd: number, outcome: SmmQaOutcome, refundVnd = 0
): { status: SmmQaOutcome; refundVnd: number } {
  if (!Number.isSafeInteger(chargedVnd) || chargedVnd <= 0 ||
    !Number.isSafeInteger(refundVnd) || refundVnd < 0) {
    throw new Error("Số tiền quyết toán không hợp lệ")
  }
  if (outcome === "COMPLETED" && refundVnd === 0) return { status: outcome, refundVnd: 0 }
  if (outcome === "CANCELED" && refundVnd === chargedVnd) return { status: outcome, refundVnd }
  if (outcome === "PARTIAL" && refundVnd > 0 && refundVnd < chargedVnd) return { status: outcome, refundVnd }
  throw new Error("Tiền hoàn phải bằng 0 (Completed), toàn bộ (Canceled), hoặc một phần (Partial)")
}

export function smmQaSafeVnd(amount: number): number {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000_000) {
    throw new Error("Số tiền QA ngoài phạm vi an toàn")
  }
  return amount
}

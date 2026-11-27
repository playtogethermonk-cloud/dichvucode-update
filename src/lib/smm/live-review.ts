/** P45.3 deterministic production UNKNOWN review gates; no DB or HTTP. */
import { createHash } from "node:crypto"
import { canonicalLiveProviderOrderId } from "./live-dispatch"

export type LiveReviewDecision = "PROVIDER_ACCEPTED" | "NO_UPSTREAM_ORDER"
export const LIVE_REVIEW_CLAIM_STALE_MS = 15 * 60_000
export function validateLiveReviewInput(input: {
  decision: string; evidenceRef: string; upstreamOrderId?: string | null
}): { decision: LiveReviewDecision; evidenceRef: string; upstreamOrderId: string | null } {
  if (input.decision !== "PROVIDER_ACCEPTED" && input.decision !== "NO_UPSTREAM_ORDER") {
    throw new Error("Quyết định đối soát không hợp lệ")
  }
  // Reference to an externally retained, independently checked supplier case; never raw provider data.
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{11,159}$/.test(input.evidenceRef)) {
    throw new Error("Mã hồ sơ NCC phải dài 12–160 ký tự, không lưu thông tin nhạy cảm")
  }
  const upstreamOrderId = input.decision === "PROVIDER_ACCEPTED"
    ? canonicalLiveProviderOrderId(input.upstreamOrderId) : null
  if (input.decision === "NO_UPSTREAM_ORDER" && input.upstreamOrderId != null) {
    throw new Error("Không được nhập mã đơn NCC khi xác nhận NCC chưa tạo đơn")
  }
  return { decision: input.decision, evidenceRef: input.evidenceRef, upstreamOrderId }
}
export function liveReviewFingerprint(input: {
  orderId: string; dispatchId: string; claimToken: string; decision: LiveReviewDecision
  evidenceRef: string; upstreamOrderId: string | null
}) {
  return createHash("sha256").update(JSON.stringify([
    input.orderId.toLowerCase(), input.dispatchId.toLowerCase(), input.claimToken,
    input.decision, input.evidenceRef, input.upstreamOrderId,
  ])).digest("hex")
}
export function canReviewLiveUnknown(input: {
  state: string; orderStatus: string; qaSandbox: boolean; chargedVnd: number; refundedVnd: number
  reservedVnd: number; claimToken?: string | null; claimedAt?: Date | null; now: Date
}) {
  return (input.state === "CLAIMED" || input.state === "UNKNOWN") &&
    (input.orderStatus === "SUBMITTING" || input.orderStatus === "UNKNOWN_UPSTREAM") &&
    input.qaSandbox === false && input.chargedVnd === 0 && input.refundedVnd === 0 &&
    Number.isSafeInteger(input.reservedVnd) && input.reservedVnd > 0 &&
    typeof input.claimToken === "string" && input.claimToken.length >= 16 &&
    input.claimedAt instanceof Date && Number.isFinite(input.claimedAt.getTime()) &&
    Number.isFinite(input.now.getTime()) &&
    input.now.getTime() - input.claimedAt.getTime() >= LIVE_REVIEW_CLAIM_STALE_MS
}
export function isSeparateLiveApprover(proposer: string, approver: string) {
  return /^[a-f\d]{24}$/i.test(proposer) && /^[a-f\d]{24}$/i.test(approver) &&
    proposer.toLowerCase() !== approver.toLowerCase()
}
export function liveHeldJournalIntact(input: {
  orderId: string; userId: string; amount: number; rows: Array<{
    businessKey: string; userId: string; kind: string; status: string; amountVnd: number
  }>
}) {
  return Number.isSafeInteger(input.amount) && input.amount > 0 && input.rows.length === 1 &&
    input.rows[0].businessKey === `smm:${input.orderId}:RESERVE` &&
    input.rows[0].userId === input.userId && input.rows[0].kind === "RESERVE" &&
    input.rows[0].status === "APPLIED" && input.rows[0].amountVnd === input.amount
}

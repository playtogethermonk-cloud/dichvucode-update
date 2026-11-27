/** X08: time-limited, explicit-consent, read-only SUPPORT SUMMARY. Never impersonate a login session. */
export const SMM_SUPPORT_REQUEST_MS = 24 * 60 * 60 * 1000
export const SMM_SUPPORT_APPROVAL_MS = 15 * 60 * 1000
export const SMM_SUPPORT_AUDIT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000
export const SMM_SUPPORT_STATES = ["PENDING", "APPROVED", "DENIED", "REVOKED", "EXPIRED"] as const
export type SmmSupportState = typeof SMM_SUPPORT_STATES[number]
export function supportAccessEnabled(value: string | undefined) { return value === "true" }
export function supportReason(value: string): string {
  if (/[<>\u0000-\u001f]/.test(value)) throw new Error("INVALID_SUPPORT_REASON")
  const text = value.trim().replace(/\s+/g, " ")
  if (text.length < 10 || text.length > 300 || /[<>\u0000-\u001f]/.test(text)) throw new Error("INVALID_SUPPORT_REASON")
  return text
}
export function supportGrantActive(input: { status: SmmSupportState; adminId: string; userId: string;
  requestExpiresAt: Date; approvedUntil?: Date | null }, actorAdminId: string, now = new Date()) {
  return input.status === "APPROVED" && input.adminId === actorAdminId && input.userId !== actorAdminId &&
    input.approvedUntil instanceof Date && input.approvedUntil.getTime() > now.getTime()
}
export function supportRequestPending(input: { status: SmmSupportState; requestExpiresAt: Date }, now = new Date()) {
  return input.status === "PENDING" && input.requestExpiresAt.getTime() > now.getTime()
}
/** Only these fields may cross the approval boundary. Absolutely no JWT, email, wallet or target URL. */
export function buildSmmSupportSummary(input: { username: string; count: number;
  orders: Array<{ id: string; status: string; createdAt: Date }> }) {
  return { username: input.username, totalSmmOrders: input.count,
    recentSmmOrders: input.orders.slice(0, 5).map(o => ({ id: o.id, status: o.status,
      createdAt: o.createdAt.toISOString() })) }
}

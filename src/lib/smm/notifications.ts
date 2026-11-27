/**
 * SMM notification policy. Pure functions are deliberately independent of
 * MongoDB, SMTP and Telegram so production/QA gates are testable in isolation.
 */
export const SMM_NOTIFIABLE_STATUSES = ["PROCESSING", "PARTIAL", "COMPLETED", "CANCELED", "REJECTED"] as const
export type SmmNotifiableStatus = (typeof SMM_NOTIFIABLE_STATUSES)[number]
export type SmmNotificationChannel = "email" | "telegram"

export function smmNotificationsMaySend(config: {
  mode?: string
  checkoutEnabled?: string
  deliveryEnabled?: string
}): boolean {
  // These three independent gates MUST all be true. No sandbox deliveries.
  return config.mode === "live" && config.checkoutEnabled === "true" &&
    config.deliveryEnabled === "true"
}

export function smmCanQueueStatus(input: {
  status: string
  qaSandbox: boolean
  eventId: string
}): input is typeof input & { status: SmmNotifiableStatus } {
  return input.qaSandbox === false &&
    (SMM_NOTIFIABLE_STATUSES as readonly string[]).includes(input.status) &&
    /^[a-zA-Z0-9_-]{12,100}$/.test(input.eventId)
}

export function smmCanDeliverStatus(input: {
  orderStatus: string
  eventStatus: string
  qaSandbox: boolean
  optedIn: boolean
  accountBanned: boolean
  recipientVerified: boolean
}): boolean {
  return !input.qaSandbox && input.optedIn && !input.accountBanned &&
    input.recipientVerified && input.orderStatus === input.eventStatus &&
    (SMM_NOTIFIABLE_STATUSES as readonly string[]).includes(input.eventStatus)
}

export function smmEscapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c] ?? c))
}

export function smmStatusNotificationCopy(status: SmmNotifiableStatus, orderId: string): {
  subject: string
  html: string
  telegram: string
} {
  if (!/^[0-9a-f]{24}$/i.test(orderId)) throw new Error("Mã đơn SMM không hợp lệ")
  const label: Record<SmmNotifiableStatus, string> = {
    PROCESSING: "đang xử lý", PARTIAL: "hoàn thành một phần",
    COMPLETED: "đã hoàn tất", CANCELED: "đã bị hủy", REJECTED: "không được tiếp nhận",
  }
  const shortId = orderId.slice(-8).toUpperCase()
  const content = `Đơn SMM #${shortId} ${label[status]}. Vui lòng đăng nhập VNHOST để xem chi tiết.`
  return { subject: `VNHOST · Cập nhật đơn SMM #${shortId}`,
    html: `<p>${smmEscapeHtml(content)}</p>`, telegram: smmEscapeHtml(content) }
}

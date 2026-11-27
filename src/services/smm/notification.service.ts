/**
 * SMM A07 opt-in notifications and fail-closed outbox.
 * This module does NOT change orders or money. Future real order transitions
 * must enqueue while holding their MongoDB transaction session.
 */
import { Types, type ClientSession } from "mongoose"
import { connectDB } from "@/lib/db"
import { User } from "@/models/user.model"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmNotificationPreference } from "@/models/smm-notification-preference.model"
import { SmmNotificationOutbox } from "@/models/smm-notification-outbox.model"
import { smmCanQueueStatus, smmCanDeliverStatus, smmNotificationsMaySend,
  smmStatusNotificationCopy, smmEscapeHtml, type SmmNotifiableStatus } from "@/lib/smm/notifications"
import { sendRawMail } from "@/lib/send-mail"
import { sendTelegramUser } from "@/lib/send-telegram"

const oid = (raw: string): Types.ObjectId => {
  if (!/^[0-9a-f]{24}$/i.test(raw)) throw new Error("ID không hợp lệ")
  return new Types.ObjectId(raw)
}
export async function getMySmmNotificationPreferences(userId: string) {
  await connectDB()
  const row = await SmmNotificationPreference.findOne({ userId: oid(userId) }).lean()
  return { emailEnabled: row?.emailEnabled === true, telegramEnabled: row?.telegramEnabled === true,
    deliveryEnabled: smmNotificationsMaySend({ mode: process.env.SMM_MODE,
      checkoutEnabled: process.env.SMM_CHECKOUT_ENABLED,
      deliveryEnabled: process.env.SMM_NOTIFICATION_DELIVERY_ENABLED }) }
}

export async function saveMySmmNotificationPreferences(userId: string,
  prefs: { emailEnabled: boolean; telegramEnabled: boolean }) {
  await connectDB()
  const row = await SmmNotificationPreference.findOneAndUpdate({ userId: oid(userId) },
    { $set: { emailEnabled: prefs.emailEnabled, telegramEnabled: prefs.telegramEnabled } },
    { upsert: true, new: true, setDefaultsOnInsert: true })
  return { emailEnabled: row.emailEnabled, telegramEnabled: row.telegramEnabled }
}

/**
 * Enqueue strictly inside the same transaction as the canonical order update.
 * eventId must identify that exact state transition; retries use the same ID.
 * No outgoing mail/Telegram can be sent from this method.
 */
export async function enqueueSmmStatusEvent(input: {
  orderId: string
  userId: string
  eventId: string
  status: SmmNotifiableStatus
}, session: ClientSession): Promise<number> {
  if (!session?.inTransaction()) throw new Error("Thông báo SMM phải nằm trong MongoDB transaction")
  if (!smmCanQueueStatus({ status: input.status, qaSandbox: false, eventId: input.eventId })) {
    throw new Error("Sự kiện thông báo không hợp lệ")
  }
  const orderId = oid(input.orderId), userId = oid(input.userId)
  const order = await SmmOrder.findOne({ _id: orderId, userId, qaSandbox: false,
    status: input.status }).session(session).select("_id")
  if (!order) throw new Error("Không tìm thấy đơn đã quyết toán tương ứng")
  const pref = await SmmNotificationPreference.findOne({ userId }).session(session).lean()
  if (!pref) return 0
  let queued = 0
  for (const channel of (["email", "telegram"] as const)) {
    const optedIn = channel === "email" ? pref.emailEnabled : pref.telegramEnabled
    if (!optedIn) continue
    await SmmNotificationOutbox.updateOne({ orderId, eventId: input.eventId, channel, eventStatus: input.status }, {
      $setOnInsert: { orderId, userId, eventId: input.eventId, eventStatus: input.status,
        channel, state: "PENDING" },
    }, { upsert: true, session })
    queued++
  }
  return queued
}

function assertDeliveryGate(): void {
  if (!smmNotificationsMaySend({ mode: process.env.SMM_MODE,
    checkoutEnabled: process.env.SMM_CHECKOUT_ENABLED,
    deliveryEnabled: process.env.SMM_NOTIFICATION_DELIVERY_ENABLED })) {
    throw new Error("Gửi thông báo SMM đang tắt")
  }
}

/** No HTTP or automatic cron exposure. Invoke manually only after staging sign-off. */
export async function processSmmNotificationOutbox(limit = 5): Promise<{
  selected: number; sent: number; suppressed: number; needsReview: number
}> {
  assertDeliveryGate()
  await connectDB()
  const max = Math.max(1, Math.min(10, Math.floor(limit)))
  let selected = 0, sent = 0, suppressed = 0, needsReview = 0
  for (let i = 0; i < max; i++) {
    assertDeliveryGate()
    // One atomic claim. Never recycle SENDING after timeout: a provider may
    // have accepted the message just before the process crashed.
    const item = await SmmNotificationOutbox.findOneAndUpdate({ state: "PENDING" },
      { $set: { state: "SENDING", claimedAt: new Date() } },
      { sort: { createdAt: 1 }, new: true })
    if (!item) break
    selected++
    let outcome: "SENT" | "SUPPRESSED" | "NEEDS_REVIEW" = "NEEDS_REVIEW"
    let code = "DELIVERY_UNCERTAIN"
    try {
      const order = await SmmOrder.findById(item.orderId).select("status qaSandbox userId").lean()
      const pref = await SmmNotificationPreference.findOne({ userId: item.userId }).lean()
      const user = await User.findById(item.userId)
        .select("email emailVerified banned telegramId username").lean()
      const verified = item.channel === "email"
        ? user?.emailVerified === 1 && typeof user.email === "string" && /@/.test(user.email)
        : typeof user?.telegramId === "string" && /^[1-9]\d{4,20}$/.test(user.telegramId)
      const optedIn = item.channel === "email" ? pref?.emailEnabled === true : pref?.telegramEnabled === true
      const permissible = order && user && String(order.userId) === String(item.userId) &&
        smmCanDeliverStatus({ orderStatus: order.status, eventStatus: item.eventStatus,
          qaSandbox: order.qaSandbox, optedIn, accountBanned: user.banned === 1,
          recipientVerified: Boolean(verified) })
      if (!permissible || !user) { outcome = "SUPPRESSED"; code = "PREFERENCE_OR_ORDER_CHANGED" }
      else if (item.channel === "telegram") {
        assertDeliveryGate()
        // Reuse VNHOST's Telegram user template sender (which enforces the
        // global telegram_user_status switch). Never bypass it with raw send.
        const result = await sendTelegramUser(user.telegramId, "user_order_status", {
          domain: "VNHOST", username: smmEscapeHtml(user.username || "Khách hàng"),
          order_type: "SMM", order_name: `#${String(item.orderId).slice(-8)}`,
          status: smmEscapeHtml(item.eventStatus),
          time: smmEscapeHtml(new Date().toLocaleString("vi-VN")),
        })
        if (result.success) { outcome = "SENT"; code = "OK" }
      } else {
        assertDeliveryGate()
        const message = smmStatusNotificationCopy(item.eventStatus, String(item.orderId))
        const result = await sendRawMail(user.email, message.subject, message.html)
        if (result.success) { outcome = "SENT"; code = "OK" }
      }
    } catch { /* Do not persist raw exceptions, addresses, URLs or provider messages. */ }
    await SmmNotificationOutbox.updateOne({ _id: item._id, state: "SENDING" },
      { $set: { state: outcome, outcomeCode: code, finishedAt: new Date() } })
    if (outcome === "SENT") sent++
    else if (outcome === "SUPPRESSED") suppressed++
    else needsReview++
  }
  return { selected, sent, suppressed, needsReview }
}

export async function adminSmmNotificationOutboxSummary() {
  await connectDB()
  const counts = await SmmNotificationOutbox.aggregate<{ _id: string; count: number }>([
    { $group: { _id: "$state", count: { $sum: 1 } } },
  ])
  const totalByState = Object.fromEntries(counts.map(c => [c._id, c.count]))
  return { pending: totalByState.PENDING ?? 0, sending: totalByState.SENDING ?? 0,
    sent: totalByState.SENT ?? 0, needsReview: totalByState.NEEDS_REVIEW ?? 0,
    suppressed: totalByState.SUPPRESSED ?? 0,
    deliveryEnabled: smmNotificationsMaySend({ mode: process.env.SMM_MODE,
      checkoutEnabled: process.env.SMM_CHECKOUT_ENABLED,
      deliveryEnabled: process.env.SMM_NOTIFICATION_DELIVERY_ENABLED }),
  }
}

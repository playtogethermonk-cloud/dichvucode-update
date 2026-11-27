/**
 * Notification Service — fire-and-forget helpers cho từng business event.
 *
 * Mỗi helper:
 *   - Tự lookup user email + telegramId
 *   - Gửi mail (nếu user đã verify email + smtp_notify flag bật)
 *   - Gửi tele user (nếu user đã link telegram + telegram_user_status bật)
 *   - Gửi tele admin
 *   - Best-effort: catch error không throw, log console
 *
 * Caller chỉ cần:
 *   void notifyDepositSuccess({ userId, amount, method, balance, transId })
 */
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { User } from "@/models/user.model"
import { sendMailToUser } from "@/lib/send-mail"
import { sendTelegramAdmin, sendTelegramUser } from "@/lib/send-telegram"
import type { MailTemplateKey } from "@/lib/mail-template"
import { createForUser as createInAppNotification } from "@/services/notification.service"
import { escapeHtml } from "@/lib/sanitize"
const fmt = (n: number) => new Intl.NumberFormat("vi-VN").format(Math.round(n)) + "đ"
const now = () => new Date().toLocaleString("vi-VN")
function sendMailWithLog(label: string, email: string, template: MailTemplateKey, vars: Record<string, string>): Promise<void> {
  return sendMailToUser(email, template, vars)
    .then((result) => {
      if (!result.success) {
        console.error(`[${label}] mail failed`, { template, error: result.error })
      }
    })
    .catch((error) => {
      console.error(`[${label}] mail error`, { template, error: error instanceof Error ? error.message : String(error) })
    })
}
interface UserSnapshot {
  email: string | null
  username: string
  fullname: string | null
  emailVerified: number
  telegramId: string | null
}
async function loadUser(userId: Types.ObjectId | string): Promise<UserSnapshot | null> {
  await connectDB()
  const user = await User.findById(userId)
    .select("email username fullname emailVerified telegramId")
    .lean<UserSnapshot | null>()
  return user
}
/** Helper: nên gửi mail (user verified email)? */
function canMail(user: UserSnapshot): boolean {
  return !!user.email && user.emailVerified === 1
}
// ─── Auth events ─────────────────────────────────────────────────────────
export async function notifyLogin(input: {
  userId: string | Types.ObjectId
  ip: string | null
  device: string | null
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const ip = input.ip || "unknown"
    const device = input.device || "unknown"
    const time = now()
    if (canMail(user)) {
      void sendMailToUser(user.email!, "login", { username, ip, device, time }).catch(() => { })
    }
    void sendTelegramUser(user.telegramId, "user_login", { username, ip, device, time }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "auth",
      source: "system",
      title: "Đăng nhập từ thiết bị mới",
      content: `IP: <strong>${escapeHtml(ip)}</strong> · Thiết bị: ${escapeHtml(device)}<br/>Thời gian: ${escapeHtml(time)}`,
      link: "/customer/profile?tab=security",
    })
  }
  catch (err) {
    console.error("[notifyLogin]", err)
  }
}
export async function notifyRegister(input: {
  userId: string | Types.ObjectId
  ip: string | null
  device: string | null
  ref?: string | null
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    void sendTelegramAdmin("admin_register", {
      username: user.username,
      email: user.email || "",
      ip: input.ip || "unknown",
      device: input.device || "unknown",
      ref: input.ref || "—",
      time: now(),
    }).catch(() => { })
  }
  catch (err) {
    console.error("[notifyRegister]", err)
  }
}
export async function notifyChangePassword(input: {
  userId: string | Types.ObjectId
  ip: string | null
  device: string | null
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    if (!canMail(user))
      return
    void sendMailToUser(user.email!, "change_password", {
      username: user.fullname || user.username,
      ip: input.ip || "unknown",
      device: input.device || "unknown",
      time: now(),
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "auth",
      source: "system",
      title: "Mật khẩu đã được thay đổi",
      content: `IP: <strong>${escapeHtml(input.ip || "unknown")}</strong> · Thiết bị: ${escapeHtml(input.device || "unknown")}`,
    })
  }
  catch (err) {
    console.error("[notifyChangePassword]", err)
  }
}
// ─── Deposit ─────────────────────────────────────────────────────────────
export async function notifyInvoice(input: {
  userId: string | Types.ObjectId
  amount: number
  price: number
  method: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    void sendTelegramAdmin("admin_invoice", {
      username: user.username,
      amount: fmt(input.amount),
      price: fmt(input.price),
      method: input.method,
      time: now(),
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "deposit",
      source: "system",
      title: "Hóa đơn nạp tiền đã được tạo",
      content: `Hóa đơn <strong>${fmt(input.amount)}</strong> qua ${escapeHtml(input.method)}. Vui lòng thanh toán.`,
      link: "/customer/deposit",
    })
  }
  catch (err) {
    console.error("[notifyInvoice]", err)
  }
}
export async function notifyDepositSuccess(input: {
  userId: string | Types.ObjectId
  amount: number
  balance: number
  method: string
  transId?: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const amount = fmt(input.amount)
    const balance = fmt(input.balance)
    const time = now()
    if (canMail(user)) {
      void sendMailToUser(user.email!, "deposit_success", {
        username,
        amount,
        balance,
        method: input.method,
        time,
      }).catch(() => { })
    }
    void sendTelegramAdmin("admin_deposit", {
      username: user.username,
      amount,
      method: input.method,
      trans_id: input.transId || "—",
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_deposit", {
      username,
      amount,
      method: input.method,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "deposit",
      source: "system",
      title: "Nạp tiền thành công",
      content: `Đã cộng <strong>${amount}</strong> vào số dư · Số dư hiện tại: <strong>${balance}</strong>`,
      link: "/customer/deposit",
    })
  }
  catch (err) {
    console.error("[notifyDepositSuccess]", err)
  }
}
export async function notifyCardRecharge(input: {
  userId: string | Types.ObjectId
  amount: number
  price: number
  method: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    void sendTelegramAdmin("admin_card_recharge", {
      username: user.username,
      amount: fmt(input.amount),
      price: fmt(input.price),
      method: input.method,
      time: now(),
    }).catch(() => { })
  }
  catch (err) {
    console.error("[notifyCardRecharge]", err)
  }
}
// ─── Orders ─────────────────────────────────────────────────────────────
interface OrderEventBase {
  userId: string | Types.ObjectId
  total: number
  orderId?: string
}
export async function notifyOrderWebsite(input: OrderEventBase & {
  productName: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_website", {
        username,
        product_name: input.productName,
        total,
        time,
      }).catch(() => { })
    }
    void sendTelegramAdmin("admin_order_website", {
      username: user.username,
      product_name: input.productName,
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_order", {
      username,
      service: input.productName,
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Đơn hàng website mới",
      content: `Đơn <strong>${escapeHtml(input.productName)}</strong> · Tổng: <strong>${total}</strong>`,
      link: "/customer/history",
    })
  }
  catch (err) {
    console.error("[notifyOrderWebsite]", err)
  }
}
export async function notifyOrderDomain(input: OrderEventBase & {
  domainName: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_domain", {
        username,
        domain_name: input.domainName,
        total,
        time,
      }).catch(() => { })
    }
    void sendTelegramAdmin("admin_order_domain", {
      username: user.username,
      domain_name: input.domainName,
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_order", {
      username,
      service: `Domain ${input.domainName}`,
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Đơn hàng tên miền mới",
      content: `Tên miền <strong>${escapeHtml(input.domainName)}</strong> · Tổng: <strong>${total}</strong>`,
      link: "/customer/history",
    })
  }
  catch (err) {
    console.error("[notifyOrderDomain]", err)
  }
}
export async function notifyOrderCronjob(input: OrderEventBase & {
  url: string
  interval: number
  months: number
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    const interval = String(input.interval)
    const months = String(input.months)
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_cronjob", {
        username,
        url: input.url,
        interval,
        months,
        total,
        time,
      }).catch(() => { })
    }
    void sendTelegramAdmin("admin_order_cronjob", {
      username: user.username,
      url: input.url,
      interval,
      months,
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_order", {
      username,
      service: `CronJob ${input.url}`,
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Đơn cronjob mới",
      content: `<strong>${escapeHtml(input.url)}</strong> · ${escapeHtml(months)} tháng · Tổng: <strong>${total}</strong>`,
      link: "/customer/history",
    })
  }
  catch (err) {
    console.error("[notifyOrderCronjob]", err)
  }
}
export async function notifyRenewCronjob(input: OrderEventBase & {
  url: string
  months: number
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    const months = String(input.months)
    if (canMail(user)) {
      void sendMailToUser(user.email!, "renew_cronjob", {
        username,
        url: input.url,
        months,
        total,
        time,
      }).catch(() => { })
    }
    void sendTelegramAdmin("admin_renew_cronjob", {
      username: user.username,
      url: input.url,
      months,
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_order", {
      username,
      service: `Gia hạn CronJob ${input.url}`,
      total,
      time,
    }).catch(() => { })
  }
  catch (err) {
    console.error("[notifyRenewCronjob]", err)
  }
}
export async function notifyOrderLogo(input: OrderEventBase & {
  logoName: string
  shopName: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_logo", {
        username,
        logo_name: input.logoName,
        shop_name: input.shopName,
        total,
        time,
      }).catch(() => { })
    }
    void sendTelegramAdmin("admin_order_logo", {
      username: user.username,
      logo_name: input.logoName,
      shop_name: input.shopName,
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_order", {
      username,
      service: `Logo ${input.logoName}`,
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Đơn logo mới",
      content: `<strong>${escapeHtml(input.logoName)}</strong> · Shop ${escapeHtml(input.shopName)} · Tổng: <strong>${total}</strong>`,
      link: "/customer/history",
    })
  }
  catch (err) {
    console.error("[notifyOrderLogo]", err)
  }
}
export async function notifyOrderHosting(input: OrderEventBase & {
  domainName: string
  packageName: string
  months: number
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    if (canMail(user)) {
      void sendMailWithLog("notifyOrderHosting", user.email!, "order_hosting", {
        username,
        order_id: input.orderId || "",
        package_name: input.packageName,
        domain_name: input.domainName,
        months: String(input.months),
        total,
        time,
      })
    }
    void sendTelegramAdmin("admin_order_hosting", {
      username: user.username,
      product_name: input.packageName,
      domain_name: input.domainName,
      months: String(input.months),
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_order_hosting", {
      username,
      product_name: input.packageName,
      domain_name: input.domainName,
      months: String(input.months),
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Đăng ký Hosting thành công",
content: `Hosting <strong>${escapeHtml(input.domainName)}</strong> (${escapeHtml(input.packageName)}) · ${input.months} tháng · <strong>${total}</strong>`,
      link: "/customer/history/hosting",
    })
  }
  catch (err) {
    console.error("[notifyOrderHosting]", err)
  }
}
export async function notifyRenewHosting(input: OrderEventBase & {
  domainName: string
  months: number
  packageName?: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    if (canMail(user)) {
      void sendMailWithLog("notifyRenewHosting", user.email!, "renew_hosting", {
        username,
        order_id: input.orderId || "",
        package_name: input.packageName || "",
        domain_name: input.domainName,
        months: String(input.months),
        total,
        time,
      })
    }
    void sendTelegramAdmin("admin_renew_hosting", {
      username: user.username,
      domain_name: input.domainName,
      months: String(input.months),
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_renew_hosting", {
      username,
      domain_name: input.domainName,
      months: String(input.months),
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Gia hạn Hosting thành công",
      content: `Hosting <strong>${escapeHtml(input.domainName)}</strong> +${input.months} tháng · <strong>${total}</strong>`,
      link: "/customer/history/hosting",
    })
  }
  catch (err) {
    console.error("[notifyRenewHosting]", err)
  }
}
export async function notifyOrderVps(input: OrderEventBase & {
  packageName: string
  billingCycle: string
  cpu: string | number
  ram: string | number
  disk: string | number
  os: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    if (canMail(user)) {
      void sendMailWithLog("notifyOrderVps", user.email!, "order_vps", {
        username,
        order_id: input.orderId || "",
        package_name: input.packageName,
        billing_cycle: input.billingCycle,
        cpu: String(input.cpu),
        ram: String(input.ram),
        disk: String(input.disk),
        os: input.os,
        total,
        time,
      })
    }
    void sendTelegramAdmin("admin_order_vps", {
      username: user.username,
      package_name: input.packageName,
      billing_cycle: input.billingCycle,
      cpu: String(input.cpu),
      ram: String(input.ram),
      disk: String(input.disk),
      os: input.os,
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_order_vps", {
      username,
      package_name: input.packageName,
      billing_cycle: input.billingCycle,
      cpu: String(input.cpu),
      ram: String(input.ram),
      disk: String(input.disk),
      os: input.os,
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Đăng ký Cloud VPS thành công",
      content: `Cloud VPS <strong>${escapeHtml(input.packageName)}</strong> (${escapeHtml(input.billingCycle)}) · <strong>${total}</strong>`,
      link: "/customer/history/vps",
    })
  }
  catch (err) {
    console.error("[notifyOrderVps]", err)
  }
}
export async function notifyRenewVps(input: OrderEventBase & {
  packageName: string
  billingCycle: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    if (canMail(user)) {
      void sendMailWithLog("notifyRenewVps", user.email!, "renew_vps", {
        username,
        order_id: input.orderId || "",
        package_name: input.packageName,
        billing_cycle: input.billingCycle,
        total,
        time,
      })
    }
    void sendTelegramAdmin("admin_renew_vps", {
      username: user.username,
      package_name: input.packageName,
      billing_cycle: input.billingCycle,
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_renew_vps", {
      username,
      package_name: input.packageName,
      billing_cycle: input.billingCycle,
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Gia hạn Cloud VPS thành công",
      content: `Cloud VPS <strong>${escapeHtml(input.packageName)}</strong> (${escapeHtml(input.billingCycle)}) · <strong>${total}</strong>`,
      link: "/customer/history/vps",
    })
  }
  catch (err) {
    console.error("[notifyRenewVps]", err)
  }
}
export async function notifyUpgradeVps(input: OrderEventBase & {
  packageName: string
  cpu: number
  ram: number
  disk: number
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const total = fmt(input.total)
    const time = now()
    const addonParts = [
      input.cpu > 0 ? `+${input.cpu} vCPU` : "",
      input.ram > 0 ? `+${input.ram} GB RAM` : "",
      input.disk > 0 ? `+${input.disk} GB SSD` : "",
    ].filter(Boolean)
    const addonDetails = addonParts.join(", ") || "Nâng cấp tài nguyên"
    if (canMail(user)) {
      void sendMailToUser(user.email!, "upgrade_vps" as any, {
        username,
        order_id: input.orderId || "",
        package_name: input.packageName,
        addon_details: addonDetails,
        total,
        time,
      }).catch(() => { })
    }
    void sendTelegramAdmin("admin_upgrade_vps" as any, {
      username: user.username,
      package_name: input.packageName,
      addon_details: addonDetails,
      total,
      time,
    }).catch(() => { })
    void sendTelegramUser(user.telegramId, "user_upgrade_vps" as any, {
      username,
      package_name: input.packageName,
      addon_details: addonDetails,
      total,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "order",
      source: "system",
      title: "Nâng cấp Cloud VPS thành công",
      content: `Cloud VPS <strong>${escapeHtml(input.packageName)}</strong> (${escapeHtml(addonDetails)}) · <strong>${total}</strong>`,
      link: "/customer/history/vps",
    })
  }
  catch (err) {
    console.error("[notifyUpgradeVps]", err)
  }
}
// ─── Order status update (admin → user) ─────────────────────────────────
export async function notifyOrderStatus(input: {
  userId: string | Types.ObjectId
  orderType: string
  orderName: string
  status: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const time = now()
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_status", {
        username,
        order_type: input.orderType,
        order_name: input.orderName,
        status: input.status,
        time,
      }).catch(() => { })
    }
    void sendTelegramUser(user.telegramId, "user_order_status", {
      username,
      order_type: input.orderType,
      order_name: input.orderName,
      status: input.status,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "service",
      source: "system",
      title: `Cập nhật trạng thái: ${input.orderName}`,
      content: `Trạng thái mới: <strong>${escapeHtml(input.status)}</strong>`,
      link: "/customer/history",
    })
  }
  catch (err) {
    console.error("[notifyOrderStatus]", err)
  }
}
// ─── Tickets ─────────────────────────────────────────────────────────────
export async function notifyTicketNew(input: {
  userId: string | Types.ObjectId
  ticketId: string
  title: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    void sendTelegramAdmin("admin_ticket_new", {
      username: user.username,
      ticket_id: input.ticketId,
      title: input.title,
      time: now(),
    }).catch(() => { })
  }
  catch (err) {
    console.error("[notifyTicketNew]", err)
  }
}
export async function notifyTicketReply(input: {
  userId: string | Types.ObjectId
  ticketId: string
  ticketTitle: string
  message: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const time = now()
    // Ticket reply is sent to any account with a syntactically present email;
    // email verification is intentionally not required for this notification.
    if (user.email?.trim()) {
      const recipient = user.email.replace(/^(.{2}).*(@.*)$/, "$1***$2")
      void sendMailToUser(user.email.trim(), "ticket_reply", {
        username,
        ticket_id: input.ticketId,
        ticket_title: input.ticketTitle,
        message: input.message,
        time,
      }).then((mailResult) => {
        if (!mailResult.success) {
          console.error("[notifyTicketReply] customer email was not delivered", {
            ticketId: input.ticketId,
            recipient,
            error: mailResult.error || "Unknown mail delivery error",
          })
        }
      }).catch((error) => {
        console.error("[notifyTicketReply] customer email send threw", {
          ticketId: input.ticketId,
          recipient,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    }
    else {
      console.warn("[notifyTicketReply] customer has no email address", { ticketId: input.ticketId, userId: String(input.userId) })
    }
    void sendTelegramUser(user.telegramId, "user_ticket_reply", {
      username,
      ticket_id: input.ticketId,
      title: input.ticketTitle,
      message: input.message,
      time,
    }).catch(() => { })
    void createInAppNotification(input.userId, {
      type: "ticket",
      source: "system",
      title: `Trả lời vé #${input.ticketId}`,
      content: `<strong>${escapeHtml(input.ticketTitle)}</strong>: ${escapeHtml(input.message.slice(0, 200))}`,
      link: `/customer/history/ticket/${input.ticketId}`,
    })
  }
  catch (err) {
    console.error("[notifyTicketReply]", err)
  }
}
export async function notifyVpsExpired(input: {
  userId: string | Types.ObjectId
  orderId: string
  vpsName: string
  ip: string
  daysUntilDelete?: number
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const time = now()
    const deleteNotice = input.daysUntilDelete !== undefined
      ? ` (còn ${input.daysUntilDelete} ngày trước khi nhà cung cấp xóa vĩnh viễn dữ liệu)`
      : ""
    void createInAppNotification(input.userId, {
      type: "service",
      source: "system",
      title: `Cloud VPS đã hết hạn: ${input.vpsName}`,
content: `Dịch vụ Cloud VPS (IP: <strong>${escapeHtml(input.ip || "N/A")}</strong>) đã quá hạn sử dụng${deleteNotice}. Nhà cung cấp sẽ tự động xóa vĩnh viễn sau 7 ngày quá hạn. Vui lòng gia hạn ngay để không bị gián đoạn và mất dữ liệu.`,
      link: `/customer/history/vps/dashboard/${input.orderId}`,
    })
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_status" as any, {
        username,
        order_type: "Cloud VPS",
        order_name: `${input.vpsName} (${input.ip || "N/A"})`,
        status: `Đã hết hạn${deleteNotice}`,
        time,
      }).catch(() => { })
    }
    void sendTelegramUser(user.telegramId, "user_order_status" as any, {
      username,
      order_type: "Cloud VPS",
      order_name: `${input.vpsName} (${input.ip || "N/A"})`,
      status: `Đã hết hạn${deleteNotice}`,
      time,
    }).catch(() => { })
  }
  catch (err) {
    console.error("[notifyVpsExpired]", err)
  }
}
export async function notifyVpsOverdueReminder(input: {
  userId: string | Types.ObjectId
  orderId: string
  vpsName: string
  ip: string
  daysOverdue: number
  daysUntilDelete: number
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const time = now()
    void createInAppNotification(input.userId, {
      type: "service",
      source: "system",
      title: `Cảnh báo quá hạn: Cloud VPS đã quá hạn ${input.daysOverdue} ngày`,
content: `Dịch vụ Cloud VPS ${escapeHtml(input.vpsName)} (IP: <strong>${escapeHtml(input.ip || "N/A")}</strong>) đã quá hạn ${input.daysOverdue} ngày. Nhà cung cấp sẽ xóa hoàn toàn sau ${input.daysUntilDelete} ngày nữa nếu không được gia hạn. Vui lòng gia hạn ngay!`,
      link: `/customer/history/vps/dashboard/${input.orderId}`,
    })
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_status" as any, {
        username,
        order_type: "Cloud VPS",
        order_name: `${input.vpsName} (${input.ip || "N/A"})`,
        status: `Quá hạn ${input.daysOverdue} ngày (còn ${input.daysUntilDelete} ngày trước khi bị xoá)`,
        time,
      }).catch(() => { })
    }
    void sendTelegramUser(user.telegramId, "user_order_status" as any, {
      username,
      order_type: "Cloud VPS",
      order_name: `${input.vpsName} (${input.ip || "N/A"})`,
      status: `Quá hạn ${input.daysOverdue} ngày (còn ${input.daysUntilDelete} ngày trước khi bị xoá)`,
      time,
    }).catch(() => { })
  }
  catch (err) {
    console.error("[notifyVpsOverdueReminder]", err)
  }
}
export async function notifyVpsDelete(input: {
  userId: string | Types.ObjectId
  orderId: string
  vpsName: string
  ip: string
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const time = now()
    void createInAppNotification(input.userId, {
      type: "service",
      source: "system",
      title: `Cloud VPS đã bị hủy / xóa hoàn toàn: ${input.vpsName}`,
content: `Dịch vụ Cloud VPS (IP: <strong>${escapeHtml(input.ip || "N/A")}</strong>) đã bị nhà cung cấp xóa hoàn toàn do quá hạn 7 ngày. Toàn bộ dữ liệu không thể phục hồi.`,
      link: `/customer/history/vps/dashboard/${input.orderId}`,
    })
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_status" as any, {
        username,
        order_type: "Cloud VPS",
        order_name: `${input.vpsName} (${input.ip || "N/A"})`,
        status: "Đã xóa hoàn toàn do quá hạn 7 ngày",
        time,
      }).catch(() => { })
    }
    void sendTelegramUser(user.telegramId, "user_order_status" as any, {
      username,
      order_type: "Cloud VPS",
      order_name: `${input.vpsName} (${input.ip || "N/A"})`,
      status: "Đã xóa hoàn toàn do quá hạn 7 ngày",
      time,
    }).catch(() => { })
  }
  catch (err) {
    console.error("[notifyVpsDelete]", err)
  }
}
export async function notifyVpsReminder(input: {
  userId: string | Types.ObjectId
  orderId: string
  vpsName: string
  ip: string
  daysLeft: number
}): Promise<void> {
  try {
    const user = await loadUser(input.userId)
    if (!user)
      return
    const username = user.fullname || user.username
    const time = now()
    void createInAppNotification(input.userId, {
      type: "service",
      source: "system",
      title: `Nhắc nhở: Cloud VPS sắp hết hạn (còn ${input.daysLeft} ngày)`,
content: `Dịch vụ Cloud VPS ${escapeHtml(input.vpsName)} (IP: <strong>${escapeHtml(input.ip || "N/A")}</strong>) còn ${input.daysLeft} ngày là hết hạn. Vui lòng gia hạn sớm để tránh gián đoạn dịch vụ.`,
      link: `/customer/history/vps/dashboard/${input.orderId}`,
    })
    if (canMail(user)) {
      void sendMailToUser(user.email!, "order_status" as any, {
        username,
        order_type: "Cloud VPS",
        order_name: `${input.vpsName} (${input.ip || "N/A"})`,
        status: `Sắp hết hạn (còn ${input.daysLeft} ngày)`,
        time,
      }).catch(() => { })
    }
    void sendTelegramUser(user.telegramId, "user_order_status" as any, {
      username,
      order_type: "Cloud VPS",
      order_name: `${input.vpsName} (${input.ip || "N/A"})`,
      status: `Sắp hết hạn (còn ${input.daysLeft} ngày)`,
      time,
    }).catch(() => { })
  }
  catch (err) {
    console.error("[notifyVpsReminder]", err)
  }
}
// Used internally to suppress unused MailTemplateKey
void (null as MailTemplateKey | null)

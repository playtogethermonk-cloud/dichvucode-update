import { createHash } from "crypto"
import { TRPCError } from "@trpc/server"
import { isValidObjectId, type Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { HostingOrder } from "@/models/service-order.model"
import { User } from "@/models/user.model"
import { deductBalanceAtomic, logBalanceChange, refundBalance } from "@/services/balance.service"
import { resolveHostingDurationPrice } from "@/services/hosting-durations.service"
import { enqueueHostingProvision } from "@/services/hosting-provision.service"
import { isProviderProvisioningEnabled } from "@/lib/service-commerce-flags"
import { encryptValue } from "@/lib/encryption"
import { validateCouponForUser, commitCouponUsage } from "@/services/coupon.service"
import { notifyOrderHosting } from "@/services/notify.service"

export type CreateHostingOrderInput = {
  packageId: string
  domain: string
  months: number
  idempotencyKey: string
  coupon?: string
  username?: string
  password?: string
}

type CreateHostingOrderResult = {
  orderId: string
  type: "hosting"
  status: "pending"
  amount: number
  currency: "VND"
  balance: number
  idempotent: boolean
  provisioning: { enabled: boolean; state: "queued" }
  message: string
}

const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

function normalizedDomain(value: string) {
  return value.trim().toLowerCase().replace(/\.+$/, "")
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function isValidContactEmail(value: unknown): boolean {
  const email = String(value ?? "").trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false
  const domain = email.split("@")[1] || ""
  return domain !== "localhost.invalid" && !domain.endsWith(".invalid") && !domain.endsWith(".localhost")
}

function fingerprint(input: { packageId: string; domain: string; months: number; coupon?: string; username?: string; passwordDigest?: string | null }) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex")
}

function serialize(order: any, balance: number, idempotent: boolean): CreateHostingOrderResult {
  const provisioningEnabled = isProviderProvisioningEnabled()
  return {
    orderId: String(order._id),
    type: "hosting",
    status: "pending",
    amount: Number(order.total),
    currency: "VND",
    balance,
    idempotent,
    provisioning: { enabled: provisioningEnabled, state: "queued" },
    message: provisioningEnabled
      ? "Đơn đã được thanh toán và đang được đưa vào hàng đợi khởi tạo dịch vụ."
      : "Đơn đã được thanh toán và đang chờ bật khởi tạo tại nhà cung cấp.",
  }
}

export type HostingQuoteInput = {
  packageId: string
  months: number
  coupon?: string
  userId?: Types.ObjectId | string | null
}

export async function findHostingPackage(packageId: string) {
  const idStr = String(packageId || "").trim()
  if (!idStr) return null

  if (isValidObjectId(idStr)) {
    const byId = (await LegacyHostingPackage.findOne({ _id: idStr, active: true }).lean()) as any
    if (byId) return byId
  }

  const legacyNum = Number(idStr)
  const orConditions: any[] = [{ legacyId: idStr }, { name: idStr }]
  if (!Number.isNaN(legacyNum) && legacyNum > 0) {
    orConditions.push({ legacyId: legacyNum })
    orConditions.push({ id: legacyNum })
  }

  return (await LegacyHostingPackage.findOne({
    $or: orConditions,
    active: true,
  }).lean()) as any
}

export async function quoteHostingOrder(input: HostingQuoteInput) {
  await connectDB()
  const pkg = await findHostingPackage(input.packageId)
  if (!pkg || pkg.features?.serviceType === "vps" || pkg.features?.type === "vps") {
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy gói Hosting khả dụng" })
  }
  const duration = await resolveHostingDurationPrice(pkg.legacyId, input.months, Number(pkg.price))
  const subtotal = Math.round(duration.price)
  let discountAmount = 0
  let couponMessage = ""
  let couponValid = false

  if (input.coupon?.trim()) {
    try {
      const couponRes = await validateCouponForUser(input.userId, input.coupon.trim(), subtotal, "hosting", { action: "new" })
      discountAmount = couponRes.discountAmount
      couponValid = true
      couponMessage = `Áp dụng mã ${couponRes.code} giảm ${couponRes.discount}% (-${discountAmount.toLocaleString("vi-VN")}đ)`
    } catch (err: any) {
      couponMessage = err.message || "Mã giảm giá không hợp lệ"
    }
  }

  const finalAmount = Math.max(0, subtotal - discountAmount)
  return {
    packageId: pkg.legacyId,
    packageName: pkg.name,
    months: input.months,
    basePrice: Number(pkg.price),
    subtotal,
    discountAmount,
    total: finalAmount,
    couponValid,
    couponMessage,
  }
}

/**
 * Phase 1 durable hosting checkout. It intentionally never calls WHM: provider
 * provisioning is a separate, explicitly reviewed phase. All money and package
 * values are derived server-side; no client supplied price is accepted.
 */
export async function createHostingOrder(
  userId: Types.ObjectId | string,
  input: CreateHostingOrderInput
): Promise<CreateHostingOrderResult> {
  await connectDB()

  const domain = normalizedDomain(input.domain)
  if (!domainPattern.test(domain)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Tên miền không hợp lệ" })
  }

  const username = input.username?.trim().toLowerCase()
  if (username && !/^[a-z][a-z0-9]{5,15}$/.test(username)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Tên đăng nhập hosting phải bắt đầu bằng chữ và có từ 6 đến 16 ký tự chữ thường hoặc số",
    })
  }

  if (input.password && (input.password.length < 8 || input.password.length > 128)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Mật khẩu hosting phải có từ 8 đến 128 ký tự",
    })
  }

  const intent = {
    packageId: input.packageId,
    domain,
    months: input.months,
    coupon: input.coupon?.trim() || undefined,
    username: input.username?.trim().toLowerCase() || undefined,
    // Include the requested password in the idempotency fingerprint without storing/logging plaintext.
    passwordDigest: input.password ? createHash("sha256").update(input.password).digest("hex") : null,
  }
  const requestFingerprint = fingerprint(intent)
  const prior = await HostingOrder.findOne({ userId, idempotencyKey: input.idempotencyKey }).select("+requestFingerprint")
  if (prior) {
    if (prior.requestFingerprint !== requestFingerprint) {
      throw new TRPCError({ code: "CONFLICT", message: "Mã chống trùng đã được dùng cho một đơn khác" })
    }
    const balance =
      (await (await import("@/models/user.model")).User.findById(userId).select("money").lean() as any)?.money ?? 0
    return serialize(prior, Number(balance), true)
  }

  const pkg = await findHostingPackage(input.packageId)
  if (!pkg || pkg.features?.serviceType === "vps" || pkg.features?.type === "vps") {
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy gói Hosting khả dụng" })
  }
  const duration = await resolveHostingDurationPrice(pkg.legacyId, input.months, Number(pkg.price))
  const subtotal = Math.round(duration.price)
  if (!Number.isSafeInteger(subtotal) || subtotal <= 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Giá gói dịch vụ chưa hợp lệ" })
  }

  let discountAmount = 0
  let couponRes: any = null
  if (input.coupon?.trim()) {
    couponRes = await validateCouponForUser(userId, input.coupon.trim(), subtotal, "hosting", { action: "new" })
    discountAmount = couponRes.discountAmount
  }
  const total = Math.max(0, subtotal - discountAmount)

  const account = await User.findById(userId).select("email").lean() as { email?: string } | null
  const accountEmail = String(account?.email ?? "").trim().toLowerCase()
  if (!isValidContactEmail(accountEmail)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tài khoản chưa có email đăng ký hợp lệ để khởi tạo Hosting" })
  }

  const activeDomain = await HostingOrder.exists({
    domainName: { $regex: `^${escapeRegex(domain)}$`, $options: "i" },
    status: { $in: ["pending", "active", "suspended"] },
  })
  if (activeDomain) {
    throw new TRPCError({ code: "CONFLICT", message: "Tên miền này đã có dịch vụ đang chờ xử lý hoặc hoạt động" })
  }

  const debit = await deductBalanceAtomic(userId, total)
  if (!debit) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Số dư không đủ hoặc đã thay đổi, vui lòng thử lại" })
  }
  logBalanceChange({
    userId,
    moneyBefore: debit.moneyBefore,
    moneyAfter: debit.moneyAfter,
    moneyChange: -total,
    content: `Thanh toán đơn Hosting ${domain}`,
    module: "hosting-order",
  })

  try {
    const order = await HostingOrder.create({
      userId,
      packageId: pkg.legacyId,
      provider: "WHM",
      domainName: domain,
      email: accountEmail,
      username: username || null,
      usernameAutoGenerated: !username,
      passwordEnc: input.password ? encryptValue(input.password) : null,
      infoPackage: { name: pkg.name, legacyId: pkg.legacyId },
      price: subtotal,
      month: input.months,
      total,
      status: "pending",
      paymentStatus: "paid",
      provisioningState: "queued",
      idempotencyKey: input.idempotencyKey,
      requestFingerprint,
    })
    if (couponRes) {
      await commitCouponUsage(couponRes.couponId, userId).catch(() => {})
    }
    try {
      await enqueueHostingProvision(order._id)
    } catch {
      // The durable order remains queued; the worker reconciles missing queue records.
    }
    void notifyOrderHosting({
      userId,
      domainName: domain,
      packageName: pkg.name,
      months: input.months,
      total,
    })
    return serialize(order, debit.moneyAfter, false)
  } catch (error: any) {
    if (error?.code === 11000) {
      const existing = await HostingOrder.findOne({ userId, idempotencyKey: input.idempotencyKey }).select(
        "+requestFingerprint"
      )
      if (existing) {
        const refund = await refundBalance(userId, total)
        if (!refund)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Yêu cầu Hosting bị trùng trong lúc xử lý nhưng chưa thể hoàn giao dịch thứ hai; vui lòng liên hệ hỗ trợ",
          })
        logBalanceChange({
          userId,
          moneyBefore: refund.moneyBefore,
          moneyAfter: refund.moneyAfter,
          moneyChange: total,
          content: `Hoàn tiền giao dịch Hosting bị gửi trùng ${domain}`,
          module: "hosting-order",
          orderId: String(existing._id),
        })
        if (existing.requestFingerprint !== requestFingerprint) {
          throw new TRPCError({ code: "CONFLICT", message: "Idempotency-Key đã được dùng cho một yêu cầu Hosting có payload khác" })
        }
        return serialize(existing, refund.moneyAfter, true)
      }

      const duplicateDomain = await HostingOrder.findOne({
        domainName: { $regex: `^${escapeRegex(domain)}$`, $options: "i" },
        status: { $in: ["pending", "active", "suspended"] },
      }).select("_id").lean()
      if (duplicateDomain) {
        const refund = await refundBalance(userId, total)
        if (refund) {
          logBalanceChange({
            userId,
            moneyBefore: refund.moneyBefore,
            moneyAfter: refund.moneyAfter,
            moneyChange: total,
            content: `Hoàn tiền do domain Hosting bị trùng ${domain}`,
            module: "hosting-order",
          })
        }
        throw new TRPCError({ code: "CONFLICT", message: "Tên miền này đã có đơn Hosting đang chờ xử lý hoặc đang hoạt động" })
      }
    }

    const refund = await refundBalance(userId, total)
    if (refund) {
      logBalanceChange({
        userId,
        moneyBefore: refund.moneyBefore,
        moneyAfter: refund.moneyAfter,
        moneyChange: total,
        content: `Hoàn tiền do không thể tạo đơn Hosting ${domain}`,
        module: "hosting-order",
      })
    }
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Không thể tạo đơn. Số tiền đã được hoàn lại nếu giao dịch đã bị trừ.",
    })
  }
}

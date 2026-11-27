/**
 * Coupon controller — shared logic cho mọi module dùng coupon
 * (order, service, future: domain renew, cronjob...).
 *
 * Tách từ order.router + service.router để DRY.
 */
import { TRPCError } from "@trpc/server"
import type { Types } from "mongoose"
import { Coupon, CouponUsed } from "@/models/coupon.model"
import { User } from "@/models/user.model"
import { logger } from "@/lib/logger"
import { couponScopeAllowsPurchase } from "@/lib/smm/coupon-scope"

export interface CouponValidationResult {
  couponId: string
  code: string
  discount: number // percent
  discountAmount: number
  finalAmount: number
}

/**
 * Validate coupon (preview hoặc apply). KHÔNG inc used count —
 * caller phải gọi `commitCouponUsage` sau khi đã trừ tiền thành công.
 *
 * Throw TRPCError với message tiếng Việt nếu invalid.
 */
export async function validateCouponForUser(
  userId: Types.ObjectId | string | null | undefined,
  code: string,
  orderAmount: number,
  scope = "all",
  options?: {
    hasAddons?: boolean
    action?: "new" | "renewal"
    productId?: string
    packageId?: string
    duration?: number
  }
): Promise<CouponValidationResult> {
  const upperCode = code.trim().toUpperCase()
  const coupon = (await Coupon.findOne({ code: upperCode }).lean()) as any

  if (!coupon) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Mã giảm giá không tồn tại" })
  }
  if (coupon.isActive === false) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã giảm giá này chưa được phép sử dụng." })
  }
  const now = new Date()
  if (coupon.startDate && new Date(coupon.startDate).getTime() > now.getTime()) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Mã giảm giá chỉ có hiệu lực từ ngày ${new Date(coupon.startDate).toLocaleDateString("vi-VN")}`,
    })
  }
  if (coupon.endDate && new Date(coupon.endDate).getTime() < now.getTime()) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Mã giảm giá đã hết hạn sử dụng",
    })
  }

  if (coupon.userScope === "specific" || coupon.userScope === "multi") {
    const allowedUserIds: string[] = []
    if (coupon.targetUserId) allowedUserIds.push(String(coupon.targetUserId))
    if (Array.isArray(coupon.targetUserIds)) {
      allowedUserIds.push(...coupon.targetUserIds.map((id: any) => String(id?._id || id)))
    }
    if (!userId || !allowedUserIds.includes(String(userId))) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Mã giảm giá này chỉ dành riêng cho khách hàng được chỉ định",
      })
    }
  }

  if (userId && coupon.userAudience && coupon.userAudience !== "all") {
    const userDoc: any = await User.findById(userId).select("createdAt").lean()
    if (userDoc?.createdAt && coupon.createdAt) {
      const userCreated = new Date(userDoc.createdAt).getTime()
      const couponCreated = new Date(coupon.createdAt).getTime()

      if (coupon.userAudience === "new_users" && userCreated < couponCreated) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Mã giảm giá này chỉ dành cho người mới bạn không thể sử dụng",
        })
      }

      if (coupon.userAudience === "old_users" && userCreated >= couponCreated) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Mã giảm giá này chỉ dành cho người cũ bạn không thể sử dụng",
        })
      }
    }
  }

  if (coupon.amount <= coupon.used) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã đã hết lượt" })
  }
  if (!couponScopeAllowsPurchase(coupon.scope, scope)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã không áp dụng cho dịch vụ này" })
  }
  const action = options?.action || "new"
  const applyType = coupon.applyType || "all"
  if (applyType === "renewal" && action === "new") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Mã giảm giá này chỉ áp dụng khi gia hạn dịch vụ",
    })
  }
  if (applyType === "new" && action === "renewal") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Mã giảm giá này chỉ áp dụng khi đăng ký mới dịch vụ",
    })
  }
  if ((scope === "vps" || coupon.scope === "all" || coupon.scope === "vps") && coupon.vpsAllowAddons === false && options?.hasAddons) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Mã giảm giá này không được phép sử dụng khi mua kèm tài nguyên bổ sung",
    })
  }

  if (options?.productId && Array.isArray(coupon.applicableProducts) && coupon.applicableProducts.length > 0) {
    if (!coupon.applicableProducts.includes(String(options.productId))) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Mã giảm giá này không áp dụng cho sản phẩm này",
      })
    }
  }

  if (options?.packageId && Array.isArray(coupon.applicablePackages) && coupon.applicablePackages.length > 0) {
    if (!coupon.applicablePackages.includes(String(options.packageId))) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Mã giảm giá này không áp dụng cho gói dịch vụ được chọn",
      })
    }
  }

  if (options?.duration && Array.isArray(coupon.applicableDurations) && coupon.applicableDurations.length > 0) {
    if (!coupon.applicableDurations.includes(Number(options.duration))) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Mã giảm giá này chỉ áp dụng cho thời hạn ${coupon.applicableDurations.join(", ")} tháng`,
      })
    }
  }
  if (orderAmount < coupon.min) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Đơn tối thiểu ${coupon.min.toLocaleString()}đ`,
    })
  }
  if (coupon.max > 0 && orderAmount > coupon.max) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Đơn tối đa ${coupon.max.toLocaleString()}đ`,
    })
  }

  if (userId) {
    const userLimit = Number(coupon.userLimit) || 0
    if (userLimit > 0) {
      const usedCount = await CouponUsed.countDocuments({ couponId: coupon._id, userId })
      if (usedCount >= userLimit) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Bạn đã sử dụng hết lượt cho mã giảm giá này (Tối đa ${userLimit} lần)`,
        })
      }
    }
  }

  const discountAmount = Math.round((orderAmount * coupon.discount) / 100)
  const finalAmount = Math.max(0, orderAmount - discountAmount)

  return {
    couponId: coupon._id.toString(),
    code: coupon.code,
    discount: coupon.discount,
    discountAmount,
    finalAmount,
  }
}

/**
 * Inc coupon used count + lưu CouponUsed (best-effort, không throw).
 * Gọi sau khi đã trừ tiền user thành công.
 *
 * @param transId - Reference ID (orderId / serviceOrderId) cho audit
 */
export async function commitCouponUsage(
  couponId: string,
  userId: Types.ObjectId | string,
  transId?: string
): Promise<void> {
  let usageCreated = false
  try {
    await CouponUsed.create({
      couponId,
      userId,
      ...(transId ? { transId } : {}),
    })
    usageCreated = true

    const updated = await Coupon.updateOne(
      { _id: couponId, $expr: { $lt: ["$used", "$amount"] } },
      { $inc: { used: 1 } }
    ).exec()

    if (updated.modifiedCount === 0) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Mã đã hết lượt" })
    }
  } catch (err: any) {
    if (usageCreated) {
      await CouponUsed.deleteOne({ couponId, userId }).catch(() => {})
    }
    if (err?.code === 11000) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Bạn đã dùng mã này rồi" })
    }
    if (err instanceof TRPCError) throw err
    logger.warn("coupon commit failed", {
      module: "coupon.commitCouponUsage",
      error: (err as Error).message,
    })
    throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể dùng mã giảm giá" })
  }
}

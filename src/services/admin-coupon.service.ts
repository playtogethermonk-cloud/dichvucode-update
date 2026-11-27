import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { Coupon, CouponUsed } from "@/models/coupon.model"

export const COUPON_SCOPES = ["all", "source-code", "website", "domain", "logo", "cronjob", "hosting", "vps", "smm"] as const
export type CouponScope = (typeof COUPON_SCOPES)[number]

export interface CouponListInput {
  page: number
  limit: number
  keyword?: string
  scope?: CouponScope
  applyType?: "all" | "new" | "renewal"
}

export interface CouponWriteInput {
  code: string
  amount: number
  discount: number
  min: number
  max: number
  scope: CouponScope
  applyType?: "all" | "new" | "renewal"
  vpsAllowAddons?: boolean
  userLimit?: number
  startDate?: string | null
  endDate?: string | null
  userScope?: "all" | "specific" | "multi"
  targetUserId?: string | null
  targetUserIds?: string[]
  userAudience?: "all" | "new_users" | "old_users"
  isActive?: boolean
  applicableProducts?: string[]
  applicablePackages?: string[]
  applicableDurations?: number[]
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "")
}

function assertObjectId(id: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "ID không hợp lệ" })
  }
  return new Types.ObjectId(id)
}

function assertCouponInput(input: CouponWriteInput): CouponWriteInput {
  const code = normalizeCode(input.code)
  if (code.length < 3 || code.length > 32) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã phải từ 3-32 ký tự" })
  }
  if (input.amount < 1) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Số lượt phải lớn hơn 0" })
  }
  if (input.discount < 0 || input.discount > 100) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "% giảm phải từ 0-100" })
  }
  if (input.max > 0 && input.min > input.max) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Min không được lớn hơn max" })
  }
  return {
    ...input,
    code,
    applyType: input.applyType || "all",
    vpsAllowAddons: typeof input.vpsAllowAddons === "boolean" ? input.vpsAllowAddons : true,
    userLimit: Math.max(0, Number(input.userLimit) || 0),
    startDate: input.startDate ? (new Date(input.startDate) as any) : null,
    endDate: input.endDate ? (new Date(input.endDate) as any) : null,
    userScope: input.userScope || "all",
    targetUserId: (input.userScope === "specific" && input.targetUserId && Types.ObjectId.isValid(input.targetUserId))
      ? (new Types.ObjectId(input.targetUserId) as any)
      : null,
    targetUserIds: (Array.isArray(input.targetUserIds)
      ? input.targetUserIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id))
      : []) as any,
    userAudience: input.userAudience || "all",
    isActive: typeof input.isActive === "boolean" ? input.isActive : true,
    applicableProducts: Array.isArray(input.applicableProducts) ? input.applicableProducts : [],
    applicablePackages: Array.isArray(input.applicablePackages) ? input.applicablePackages : [],
    applicableDurations: Array.isArray(input.applicableDurations) ? input.applicableDurations : [],
  }
}
function serializeCoupon(raw: any) {
  return {
    id: raw._id?.toString?.() ?? String(raw._id ?? ""),
    code: raw.code ?? "",
    amount: raw.amount ?? 0,
    used: raw.used ?? 0,
    discount: raw.discount ?? 0,
    min: raw.min ?? 0,
    max: raw.max ?? 0,
    scope: (raw.scope ?? "all") as CouponScope,
    applyType: (raw.applyType as "all" | "new" | "renewal") || "all",
    vpsAllowAddons: raw.vpsAllowAddons !== false,
    userLimit: Number(raw.userLimit) || 0,
    startDate: raw.startDate instanceof Date ? raw.startDate.toISOString() : raw.startDate ?? null,
    endDate: raw.endDate instanceof Date ? raw.endDate.toISOString() : raw.endDate ?? null,
    userScope: raw.userScope || "all",
    targetUserId: raw.targetUserId?._id?.toString?.() ?? raw.targetUserId?.toString?.() ?? (raw.targetUserId ? String(raw.targetUserId) : null),
    targetUser: raw.targetUserId && typeof raw.targetUserId === "object" && raw.targetUserId.username ? {
      id: String(raw.targetUserId._id || raw.targetUserId.id),
      username: raw.targetUserId.username,
      email: raw.targetUserId.email,
      fullname: raw.targetUserId.fullname,
    } : null,
    targetUserIds: Array.isArray(raw.targetUserIds)
      ? raw.targetUserIds.map((u: any) => u?._id?.toString?.() ?? String(u))
      : [],
    targetUsers: Array.isArray(raw.targetUserIds)
      ? raw.targetUserIds
          .filter((u: any) => u && typeof u === "object" && u.username)
          .map((u: any) => ({
            id: String(u._id || u.id),
            username: u.username,
            email: u.email,
            fullname: u.fullname,
          }))
      : [],
    userAudience: raw.userAudience || "all",
    isActive: raw.isActive !== false,
    applicableProducts: Array.isArray(raw.applicableProducts) ? raw.applicableProducts : [],
    applicablePackages: Array.isArray(raw.applicablePackages) ? raw.applicablePackages : [],
    applicableDurations: Array.isArray(raw.applicableDurations) ? raw.applicableDurations : [],
    createdAt: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : raw.createdAt ?? null,
    updatedAt: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : raw.updatedAt ?? null,
  }
}

export async function listAdminCoupons(input: CouponListInput) {
  const page = Math.max(1, input.page)
  const limit = Math.min(100, Math.max(1, input.limit))
  const skip = (page - 1) * limit
  const filter: Record<string, unknown> = {}

  if (input.scope && input.scope !== "all") {
    filter.scope = input.scope
  }
  if (input.applyType) {
    filter.applyType = input.applyType
  }
  if (input.keyword?.trim()) {
    const safe = escapeRegex(input.keyword.trim())
    filter.$or = [
      { code: { $regex: safe, $options: "i" } },
      { scope: { $regex: safe, $options: "i" } },
    ]
  }

  const [items, total] = await Promise.all([
    Coupon.find(filter)
      .populate("targetUserId", "username email fullname").populate("targetUserIds", "username email fullname")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean<any[]>(),
    Coupon.countDocuments(filter),
  ])

  return {
    items: items.map(serializeCoupon),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  }
}

export async function createAdminCoupon(input: CouponWriteInput) {
  const payload = assertCouponInput(input)
  const exists = await Coupon.findOne({ code: payload.code }).select("_id").lean()
  if (exists) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã giảm giá đã tồn tại" })
  }
  const created = await Coupon.create(payload)
  return { success: true, message: "Đã tạo mã giảm giá", item: serializeCoupon(created.toObject()) }
}
export async function updateAdminCoupon(input: CouponWriteInput & { id: string }) {
  const id = assertObjectId(input.id)
  const payload = assertCouponInput(input)
  const duplicate = await Coupon.findOne({ _id: { $ne: id }, code: payload.code }).select("_id").lean()
  if (duplicate) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã giảm giá đã tồn tại" })
  }
  const updated = await Coupon.findOneAndUpdate(
    { _id: id },
    { $set: payload },
    { new: true }
  ).lean<any>()
  if (!updated) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Mã giảm giá không tồn tại" })
  }
  return { success: true, message: "Đã cập nhật mã", item: serializeCoupon(updated) }
}

export async function deleteAdminCoupon(id: string) {
  const couponId = assertObjectId(id)
  const used = await CouponUsed.findOne({ couponId }).select("_id").lean()
  if (used) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã đã có lịch sử sử dụng" })
  }
  const result = await Coupon.deleteOne({ _id: couponId })
  if (result.deletedCount === 0) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Mã giảm giá không tồn tại" })
  }
  return { success: true, message: "Đã xóa mã giảm giá" }
}

export async function bulkDeleteCoupons(ids: string[]) {
  const objectIds = ids.map((id) => assertObjectId(id))
  const result = await Coupon.deleteMany({ _id: { $in: objectIds } })
  return { deleted: result.deletedCount }
}


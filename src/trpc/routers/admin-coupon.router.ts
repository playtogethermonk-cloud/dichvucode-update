import { z } from "zod"
import { zObjectId, zObjectIdArray } from "@/lib/zod-schemas"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { composeKey, consumeRateLimit, mutationLimiter, readLimiter } from "@/lib/rate-limit"
import { insertLog } from "@/services/log.service"
import { User } from "@/models/user.model"
import { LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { Product } from "@/models/product.model"
import { CLOUDNEST_VPS_PLANS } from "@/lib/vps-catalog"
import {
  COUPON_SCOPES,
  createAdminCoupon,
  deleteAdminCoupon,
  bulkDeleteCoupons,
  listAdminCoupons,
  updateAdminCoupon,
} from "@/services/admin-coupon.service"

const scopeSchema = z.enum(COUPON_SCOPES)

const listInput = z.object({
  page: z.number().int().min(1).max(10_000).default(1),
  limit: z.number().int().min(1).max(100).default(20),
  keyword: z.string().trim().max(100).optional(),
  scope: scopeSchema.optional(),
  applyType: z.enum(["all", "new", "renewal"]).optional(),
}).strict()

const couponInput = z.object({
  code: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9_-]+$/, "Mã chỉ gồm chữ, số, _ hoặc -"),
  amount: z.number().int().min(1).max(1_000_000),
  discount: z.number().min(0).max(100),
  min: z.number().int().min(0).max(10_000_000_000),
  max: z.number().int().min(0).max(10_000_000_000),
  scope: scopeSchema,
  applyType: z.enum(["all", "new", "renewal"]).optional(),
  vpsAllowAddons: z.boolean().optional(),
  userLimit: z.number().int().min(0).max(1_000_000).optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  userScope: z.enum(["all", "specific", "multi"]).optional(),
  targetUserId: zObjectId.nullable().optional(),
  targetUserIds: z.array(zObjectId).optional(),
  userAudience: z.enum(["all", "new_users", "old_users"]).optional(),
  isActive: z.boolean().optional(),
  applicableProducts: z.array(z.string()).optional(),
  applicablePackages: z.array(z.string()).optional(),
  applicableDurations: z.array(z.number()).optional(),
}).strict()

const updateInput = couponInput.extend({
  id: zObjectId,
})
export const adminCouponRouter = createTRPCRouter({
  getTargetOptions: adminProcedure.query(async () => {
    await connectDB()
    const [hostingPackages, products] = await Promise.all([
      LegacyHostingPackage.find({ active: true }).select("_id legacyId name price").lean(),
      Product.find({ status: 1 }).select("_id title price").limit(100).lean(),
    ])
    const vpsPlans = CLOUDNEST_VPS_PLANS.map((p) => ({
      id: String(p.id),
      name: p.name,
      price: p.monthlyPrice,
    }))
    return {
      hostingPackages: hostingPackages.map((p: any) => ({
        id: String(p.legacyId || p._id),
        name: p.name,
        price: p.price,
      })),
      vpsPlans,
      products: products.map((p: any) => ({
        id: String(p._id),
        name: p.title,
        price: p.price,
      })),
      durations: [
        { value: 1, label: "1 Tháng" },
        { value: 3, label: "3 Tháng" },
        { value: 6, label: "6 Tháng" },
        { value: 12, label: "12 Tháng (1 Năm)" },
        { value: 24, label: "24 Tháng (2 Năm)" },
        { value: 36, label: "36 Tháng (3 Năm)" },
      ],
    }
  }),

  list: adminProcedure.input(listInput).query(async ({ ctx, input }) => {
    await consumeRateLimit(readLimiter, composeKey("admin.coupon.list", String(ctx.user._id)), "admin.coupon.list")
    await connectDB()
    return await listAdminCoupons(input)
  }),

  searchUsers: adminProcedure
    .input(z.object({ query: z.string().trim().min(1).max(64) }))
    .query(async ({ input }) => {
      await connectDB()
      const safe = input.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      const users = await User.find({
        $or: [
          { username: { $regex: safe, $options: "i" } },
          { email: { $regex: safe, $options: "i" } },
          { fullname: { $regex: safe, $options: "i" } },
        ],
      })
        .select("_id username email fullname")
        .limit(20)
        .lean()
      return users.map((u: any) => ({
        id: String(u._id),
        username: u.username,
        email: u.email,
        fullname: u.fullname || u.username,
      }))
    }),

  create: adminProcedure.input(couponInput).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.coupon.create", String(ctx.user._id)), "admin.coupon.create")
    await connectDB()
    const result = await createAdminCoupon(input)
    insertLog({ userId: ctx.user._id, action: `Admin tạo mã giảm giá ${result.item.code}`, ip: ctx.ip }).catch(() => {})
    return result
  }),

  update: adminProcedure.input(updateInput).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.coupon.update", String(ctx.user._id)), "admin.coupon.update")
    await connectDB()
    const result = await updateAdminCoupon(input)
    insertLog({ userId: ctx.user._id, action: `Admin cập nhật mã giảm giá ${result.item.code}`, ip: ctx.ip }).catch(() => {})
    return result
  }),

  delete: adminProcedure
    .input(z.object({ id: zObjectId }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.coupon.delete", String(ctx.user._id)), "admin.coupon.delete")
      await connectDB()
      const result = await deleteAdminCoupon(input.id)
      insertLog({ userId: ctx.user._id, action: `Admin xóa mã giảm giá ${input.id}`, ip: ctx.ip }).catch(() => {})
      return result
    }),

  bulkDelete: adminProcedure
    .input(z.object({ ids: zObjectIdArray }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.coupon.bulkDelete", String(ctx.user._id)), "admin.coupon.bulkDelete")
      await connectDB()
      const result = await bulkDeleteCoupons(input.ids)
      insertLog({ userId: ctx.user._id, action: `Admin bulk xóa ${result.deleted} mã giảm giá`, ip: ctx.ip }).catch(() => {})
      return result
    }),
})

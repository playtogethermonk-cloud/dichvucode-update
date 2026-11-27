import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, protectedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { requireStoreRole, requireExtraEnabled } from "@/features/marketplace/extension-guards"
import { MarketVoucher } from "@/features/marketplace/voucher-models"
import { normalizeVoucherCode } from "@/features/marketplace/voucher-policy.mjs"
const id = z.string().regex(/^[a-f\d]{24}$/i)
export const marketplaceVouchersRouter = createTRPCRouter({
  myVouchers: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    const vouchers = await MarketVoucher.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(100).lean()
    return vouchers.map(v => ({
      id: String(v._id), code: v.code, percent: v.percent,
      minSubtotal: v.minSubtotal, maxUses: v.maxUses, usedCount: v.usedCount,
      startsAt: v.startsAt, endsAt: v.endsAt, active: v.active
    }))
  }),
  create: protectedProcedure.input(z.object({
    code: z.string().min(4).max(24), percent: z.number().int().min(1).max(80),
    minSubtotal: z.number().int().min(1000).max(1000000000),
    maxUses: z.number().int().min(1).max(100000),
    startsAt: z.date(), endsAt: z.date(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.voucher.create", String(ctx.user._id)), "seller vouchers")
    await connectDB()
    await requireExtraEnabled("sellerVouchers")
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner || store.status !== "ACTIVE")
      throw new TRPCError({ code: "FORBIDDEN" })
    let code: string
    try {
      code = normalizeVoucherCode(input.code)
    }
    catch {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Mã chỉ gồm chữ A–Z, số, gạch ngang hoặc gạch dưới" })
    }
    const now = Date.now(), start = input.startsAt.getTime(), end = input.endsAt.getTime()
    if (start < now - 60000 || end <= now || end <= start || end - start > 90 * 86400000)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Thời hạn voucher phải trong 90 ngày và chưa hết hạn" })
    if (await MarketVoucher.countDocuments({ storeId: store._id }) >= 100)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Đã đạt giới hạn 100 voucher" })
    try {
      const v = await MarketVoucher.create({
        storeId: store._id, code, percent: input.percent,
        minSubtotal: input.minSubtotal, maxUses: input.maxUses,
        startsAt: input.startsAt, endsAt: input.endsAt
      })
      return { id: String(v._id) }
    }
    catch (error) {
      if ((error as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Voucher đã tồn tại trong gian hàng" })
      throw error
    }
  }),
  setActive: protectedProcedure.input(z.object({ voucherId: id, active: z.boolean() })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(String(ctx.user._id))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    const v = await MarketVoucher.findOneAndUpdate({ _id: input.voucherId, storeId: store._id }, { $set: { active: input.active } }, { new: true })
    if (!v)
      throw new TRPCError({ code: "NOT_FOUND" })
    return { ok: true }
  }),
})

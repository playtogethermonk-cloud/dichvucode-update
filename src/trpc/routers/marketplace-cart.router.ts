import { z } from "zod"
import { createTRPCRouter, protectedProcedure } from "../init"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { checkoutMarketCart, MarketCartGroup } from "@/features/marketplace/cart"
import { connectDB } from "@/lib/db"
import { MarketOrder } from "@/features/marketplace/models"
const id = z.string().regex(/^[a-f\d]{24}$/i)
export const marketplaceCartRouter = createTRPCRouter({
  checkout: protectedProcedure.input(z.object({
    idempotencyKey: z.uuid(),
    voucherCode: z.string().max(24).optional(),
    quoteId: id.optional(),
    negotiationId: id.optional(), reservationId: id.optional(), recurringRunId: id.optional(),
    milestoneContractId: id.optional(), milestoneId: id.optional(),
    items: z.array(z.object({ productId: id, quantity: z.number().int().min(1).max(500) }).strict()).min(1).max(10),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.cart.checkout", String(ctx.user._id)), "cart checkout")
return checkoutMarketCart(ctx.user._id, input.idempotencyKey, input.items, input.voucherCode, input.quoteId, "", "",
      input.negotiationId, input.reservationId, input.recurringRunId, input.milestoneContractId, input.milestoneId)
  }),
  myGroups: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const groups = await MarketCartGroup.find({ buyerId: ctx.user._id }).sort({ createdAt: -1 }).limit(30).lean()
    const orders = await MarketOrder.find({ _id: { $in: groups.flatMap(g => g.orderIds) }, buyerId: ctx.user._id }).lean()
    const map = new Map(orders.map(o => [String(o._id), o]))
    return groups.map(g => ({
      id: String(g._id), total: g.total, createdAt: g.createdAt,
      orders: g.orderIds.map(id => map.get(String(id))).filter((o): o is NonNullable<typeof o> => !!o)
        .map(o => ({ id: String(o._id), productName: o.productName, status: o.status, total: o.total }))
    }))
  }),
})

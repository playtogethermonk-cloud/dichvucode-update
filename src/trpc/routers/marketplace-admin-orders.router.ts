import { z } from "zod"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { MarketOrder } from "@/features/marketplace/models"
export const adminMarketplaceOrdersRouter = createTRPCRouter({
list: adminProcedure.input(z.object({ status: z.enum(["ALL", "AWAITING_SELLER", "PROCESSING", "RECONCILING", "DISPUTED", "DELIVERED",
    "COMPLETED", "CANCELLED"]).default("RECONCILING"), page: z.number().int().min(1).default(1) })).query(async ({ input }) => {
    await connectDB()
    const filter = input.status === "ALL" ? {} : { status: input.status }
const [orders, total] = await Promise.all([MarketOrder.find(filter).sort({ createdAt: -1 }).skip((input.page - 1) * 20).limit(20).lean(),
      MarketOrder.countDocuments(filter)])
    return {
      total, orders: orders.map(o => ({
        id: String(o._id), buyerId: String(o.buyerId), sellerId: String(o.sellerId),
productName: o.productName, total: o.total, refundedAmount: o.refundedAmount || 0, deliveredQuantity: o.deliveredQuantity || 0,
          releasedAmount: o.releasedAmount || 0, quantity: o.quantity, status: o.status, paymentStatus: o.paymentStatus,
        disputeReason: o.disputeReason || "", deliveryMode: o.deliveryMode, createdAt: o.createdAt, deadlineAt: o.deadlineAt, reviewDeadlineAt: o.reviewDeadlineAt ?? null
      }))
    }
  })
})

/** Cross-channel inbox index. No message bodies from other accounts are queried or leaked. */
import { z } from "zod"
import { createTRPCRouter, protectedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { MarketOrder, MarketStore } from "@/features/marketplace/models"
import { MarketStoreThread } from "@/features/marketplace/storefront-messages"
import { MarketOrderMessage } from "@/features/marketplace/extension-models"
import { Types } from "mongoose"
export const marketplaceInboxRouter = createTRPCRouter({
  overview: protectedProcedure.input(z.object({ limit: z.number().int().min(5).max(50).default(30) }).default({ limit: 30 })).query(async ({ ctx, input }) => {
    await connectDB()
    const uid = ctx.user._id
    const ownStores = await MarketStore.find({ ownerId: uid, status: { $ne: "BANNED" } }).select("_id name").lean()
    const ownerStoreIds = ownStores.map(s => s._id)
    const [storeThreads, orderRows] = await Promise.all([
      MarketStoreThread.find({ $or: [{ buyerId: uid }, { storeId: { $in: ownerStoreIds } }] }).sort({ lastMessageAt: -1 }).limit(input.limit).lean(),
MarketOrder.find({ $or: [{ buyerId: uid },
        { sellerId: uid }] }).sort({ updatedAt: -1 }).limit(100).select("_id buyerId sellerId storeId productName status createdAt").lean(),
    ])
    const recent = await MarketOrderMessage.aggregate<{
      _id: Types.ObjectId
      lastAt: Date
      lastBody: string
      senderId: Types.ObjectId
    }>([
      { $match: { orderId: { $in: orderRows.map(o => o._id) } } }, { $sort: { createdAt: -1 } },
      { $group: { _id: "$orderId", lastAt: { $first: "$createdAt" }, lastBody: { $first: "$body" }, senderId: { $first: "$senderId" } } },
      { $sort: { lastAt: -1 } }, { $limit: input.limit },
    ])
    const storeNames = await MarketStore.find({ _id: { $in: storeThreads.map(t => t.storeId) } }).select("_id name slug").lean()
    const byStore = new Map(storeNames.map(s => [String(s._id), s]))
    const byOrder = new Map(orderRows.map(o => [String(o._id), o]))
    const inbox = [
      ...storeThreads.map(t => {
        const mine = String(t.buyerId) === String(uid)
        const shop = byStore.get(String(t.storeId))
        const msg = t.messages?.[t.messages.length - 1]
        return {
id: String(t._id), kind: "STORE" as const, title: shop?.name || "Gian hàng", description: msg?.body?.slice(0,
            160) || "Tin nhắn gian hàng", lastAt: t.lastMessageAt,
          href: mine ? `/customer/marketplace/messages?storeId=${t.storeId}` : "/seller/messages", mine: msg ? String(msg.senderId) === String(uid) : false
        }
      }),
      ...recent.flatMap(m => {
        const order = byOrder.get(String(m._id))
        if (!order)
          return []
        const mine = String(order.buyerId) === String(uid)
        return [{
          id: String(m._id), kind: "ORDER" as const, title: order.productName, description: (m.lastBody || "").slice(0, 160), lastAt: m.lastAt,
          href: mine ? `/customer/orders/${order._id}` : `/seller/orders?orderId=${order._id}`, mine: String(m.senderId) === String(uid)
        }]
      }),
    ].sort((a, b) => new Date(b.lastAt || 0).getTime() - new Date(a.lastAt || 0).getTime()).slice(0, input.limit)
    return { items: inbox, totalShown: inbox.length, notice: "Danh sách tổng hợp từ tin nhắn Shop và tin nhắn theo đơn. Nội dung đầy đủ tại từng hội thoại." }
  }),
})

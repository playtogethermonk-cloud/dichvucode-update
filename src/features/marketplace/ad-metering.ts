import type { Types } from "mongoose"
import { MarketPromotionRequest } from "@/features/marketplace/promotion-models"
import { MarketAdEvent, MarketAdConversion } from "@/features/marketplace/promotion-analytics-models"
import { withMarketTransaction } from "@/features/marketplace/finance"
import { TRPCError } from "@trpc/server"
/** Non-billable events are rejected, never billed beyond a manually verified prepaid budget.
 * This is not an anti-bot certification: authenticated repeat actions are still suspect;
 * Admin must reconcile metering before treating reports as final billing evidence.
 */
export async function meterAdEvent(promotionId: string, viewerId: Types.ObjectId, kind: "IMPRESSION" | "CLICK") {
  const today = new Date().toISOString().slice(0, 10), now = new Date()
  return withMarketTransaction(async (session) => {
const p = await MarketPromotionRequest.findOne({ _id: promotionId, type: "SPONSORED_PRODUCT", status: "ACTIVE",
      startsAt: { $lte: now }, endsAt: { $gt: now } }).session(session)
    if (!p?.productId)
      return { recorded: false, reason: "INACTIVE" }
    if (String(p.sellerId) === String(viewerId))
      return { recorded: false, reason: "SELF" }
    if ((p.billingMode !== "FLAT_DAY") && p.spentVnd >= p.amount)
      return { recorded: false, reason: "BUDGET" }
    if (kind === "CLICK" && !await MarketAdEvent.exists({ promotionId: p._id, viewerId, day: today, kind: "IMPRESSION" }).session(session))
      return { recorded: false, reason: "NO_IMPRESSION" }
    if (await MarketAdEvent.exists({ promotionId: p._id, viewerId, day: today, kind }).session(session))
      return { recorded: false, reason: "DUPLICATE" }
    const oldImpressions = p.impressions || 0, nextImpressions = oldImpressions + (kind === "IMPRESSION" ? 1 : 0)
    const billing = p.billingMode || "FLAT_DAY", price = p.unitEventPrice || 0
    const charge = billing === "CPC" && kind === "CLICK" ? price :
      billing === "CPM" && kind === "IMPRESSION" ? Math.floor(nextImpressions * price / 1000) - Math.floor(oldImpressions * price / 1000) : 0
    const dailySpent = p.dailySpentDay === today ? (p.dailySpentVnd || 0) : 0
    if (charge > 0 && p.dailyBudgetVnd > 0 && dailySpent + charge > p.dailyBudgetVnd)
      return { recorded: false, reason: "DAILY_CAP" }
    if (charge > 0 && p.spentVnd + charge > p.amount) {
      p.status = "EXHAUSTED"
      await p.save({ session })
      return { recorded: false, reason: "BUDGET" }
    }
    await MarketAdEvent.create([{ promotionId: p._id, storeId: p.storeId, productId: p.productId, viewerId, day: today, kind, billedVnd: charge }], { session })
    const committed = await MarketPromotionRequest.updateOne({ _id: p._id, status: "ACTIVE" }, {
      $inc: { impressions: kind === "IMPRESSION" ? 1 : 0, clicks: kind === "CLICK" ? 1 : 0, spentVnd: charge },
      $set: { dailySpentDay: today, dailySpentVnd: dailySpent + charge }
    }, { session })
    if (committed.modifiedCount !== 1)
      throw new TRPCError({ code: "CONFLICT", message: "Số liệu quảng cáo vừa thay đổi" })
    return { recorded: true, charged: charge }
  })
}
/** Last authenticated ad click (7 days) is credited to an order in the SAME checkout transaction.
 * This is attributed order value, not final settled revenue or a guaranteed causal conversion.
 */
export async function attributeAdConversions(orders: Array<{
  _id: Types.ObjectId
  productId: Types.ObjectId
  storeId: Types.ObjectId
  total: number
}>, buyerId: Types.ObjectId, session: import("mongoose").ClientSession) {
  const since = new Date(Date.now() - 7 * 86400000)
  for (const order of orders) {
    const event = await MarketAdEvent.findOne({ viewerId: buyerId, productId: order.productId, kind: "CLICK", createdAt: { $gte: since } })
      .sort({ createdAt: -1 }).session(session).lean()
    if (!event || String(event.storeId) !== String(order.storeId))
      continue
    // Keep provenance even if the campaign has expired since the click.
    await MarketAdConversion.create([{
      orderId: order._id, promotionId: event.promotionId, storeId: order.storeId,
      productId: order.productId, buyerId, orderTotal: order.total
    }], { session })
  }
}

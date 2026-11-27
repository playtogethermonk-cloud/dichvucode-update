import { escrowDeadline, DEFAULT_ESCROW_HOURS } from "@/features/marketplace/escrow-policy.mjs"
import { MarketOrder, MarketStock } from "@/features/marketplace/models"
import { User } from "@/models/user.model"
import { decryptValue, encryptValue } from "@/lib/encryption"
import { consumeBalanceReservationAtomic, logBalanceChange } from "@/services/balance.service"

/** Recover local inventory/manual after crash; no external provider request. */
export async function recoverMarketDelivery(orderId: string) {
  const order = await MarketOrder.findById(orderId).select("+encryptedDelivery")
  if (!order || order.paymentStatus !== "RESERVED" || !["PROCESSING", "RECONCILING", "PENDING_PAYMENT"].includes(order.status)) return { status: "SKIPPED" }
  if (order.deliveryMode === "SUPPLIER_API") return { status: "SKIPPED" }
  const rows = await MarketStock.find({ orderId: order._id, status: { $in: ["RESERVED", "DELIVERED"] } }).select("+encryptedContent").sort({ _id: 1 })
  if (rows.length !== order.quantity) return { status: "REVIEW_STOCK_COUNT" }
  const encrypted = order.encryptedDelivery || encryptValue(rows.map((item,i) => {
    const content = decryptValue(item.encryptedContent)
    if (!content) throw new Error("INVALID_STOCK_ENCRYPTION")
    return `${i+1}. ${content}`
  }).join("\n"))
  // Persist durable encrypted payload before touching the buyer's funds.
  await MarketOrder.updateOne({ _id: order._id, paymentStatus: "RESERVED" }, { $set: { encryptedDelivery: encrypted } })
  const charge = await consumeBalanceReservationAtomic(order.buyerId, order.total, order.referenceId)
  if (!charge) return { status: "REVIEW_PAYMENT" }
  if (!charge.idempotent) logBalanceChange({ userId: order.buyerId, moneyBefore: charge.moneyBefore, moneyAfter: charge.moneyAfter,
    moneyChange: -order.total, content: `Mua MMO #${String(order._id)}`, module: "marketplace", orderId })
  const deliveredAt = new Date()
  const updated = await MarketOrder.updateOne({ _id: order._id, status: { $in: ["PROCESSING", "RECONCILING", "PENDING_PAYMENT"] }, paymentStatus: "RESERVED" },
    { $set: { status: "DELIVERED", paymentStatus: "CHARGED", deliveredAt,
      reviewDeadlineAt: escrowDeadline(deliveredAt, order.escrowHours ?? DEFAULT_ESCROW_HOURS), encryptedDelivery: encrypted } })
  if (!updated.modifiedCount) return { status: "REVIEW_ORDER_RACE" }
  await MarketStock.updateMany({ orderId: order._id, status: "RESERVED" }, { $set: { status: "DELIVERED", deliveredAt: new Date() } })
  return { status: "DELIVERED" }
}

/** Repair old one-item checkout crashes before the order's first status transition. */
export async function recoverPendingMarketCheckout(orderId: string) {
  const order = await MarketOrder.findById(orderId)
  if (!order || order.status !== "PENDING_PAYMENT" || !["PENDING", "RESERVED"].includes(order.paymentStatus)) return { status: "SKIPPED" }
  const user = await User.findById(order.buyerId).select(`balanceReservations.${order.referenceId}`).lean() as any
  const reservation = user?.balanceReservations?.[order.referenceId]
  if (order.paymentStatus === "PENDING") {
    if (reservation?.status === "reserved" && reservation.amount === order.total) {
      await MarketOrder.updateOne({ _id: order._id, status: "PENDING_PAYMENT", paymentStatus: "PENDING" }, { $set: { paymentStatus: "RESERVED" } })
    } else if (reservation?.status === "consumed") {
      await MarketOrder.updateOne({ _id: order._id }, { $set: { status: "RECONCILING" } })
      return { status: "RECONCILING" }
    } else {
      await MarketOrder.updateOne({ _id: order._id, status: "PENDING_PAYMENT", paymentStatus: "PENDING" },
        { $set: { status: "CANCELLED", paymentStatus: "RELEASED" } })
      return { status: "CANCELLED" }
    }
  }
  if (order.deliveryMode === "MANUAL") {
    await MarketOrder.updateOne({ _id: order._id, status: "PENDING_PAYMENT", paymentStatus: "RESERVED" },
      { $set: { status: "AWAITING_SELLER" } })
    return { status: "AWAITING_SELLER" }
  }
  await MarketOrder.updateOne({ _id: order._id, status: "PENDING_PAYMENT", paymentStatus: "RESERVED" }, { $set: { status: "RECONCILING" } })
  return recoverMarketDelivery(String(order._id))
}

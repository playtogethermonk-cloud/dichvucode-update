import { releaseExpiredV4Reservations, issueV4RecurringReminders, runV4SellerPricingRules, collectV4QualityAlerts } from "@/features/marketplace/v4-maintenance"
import { NextRequest, NextResponse } from "next/server"
import { createHash, timingSafeEqual } from "node:crypto"
import { connectDB } from "@/lib/db"
import { MarketOrder } from "@/features/marketplace/models"
import { settleMarketOrder } from "@/features/marketplace/finance"
import { releaseBalanceReservationAtomic } from "@/services/balance.service"
import { createForUser } from "@/services/notification.service"
import { recoverMarketDelivery, recoverPendingMarketCheckout } from "@/features/marketplace/recovery"
import { processSupplierOrder } from "@/features/marketplace/supplier-purchase"
import { ensureOfficialMarketStore } from "@/features/marketplace/official-store"
import { syncDueSuppliers } from "@/features/marketplace/supplier-sync"
import { processMarketSearchAlerts } from "@/features/marketplace/search-alerts"
import { processPremiumMaintenance } from "@/features/marketplace/promotion-maintenance"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const equal = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest())
/** Trigger from a trusted cron/scheduler using Authorization: Bearer <MARKETPLACE_WORKER_TOKEN>. */
export async function POST(request: NextRequest) {
  const secret = process.env.MARKETPLACE_WORKER_TOKEN
  const bearer = request.headers.get("authorization") || ""
  if (!secret || secret.length < 32 || !bearer.startsWith("Bearer ") || !equal(bearer.slice(7), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    await connectDB()
    // Upgrade an existing old Admin-owned official store to system ownership.
    // Do not prevent unrelated Seller settlements if legacy store needs manual repair.
    try {
      await ensureOfficialMarketStore()
    }
    catch (error) {
      console.error("[marketplace] Official store migration requires review", error instanceof Error ? error.message : "unknown")
    }
    const now = new Date()
const result = { settled: 0, cancelled: 0, recovered: 0, apiDelivered: 0, apiReconciliation: 0, suppliersSynced: 0, searchAlerts: 0,
      premiumReminders: 0, promotionsExpired: 0, reservationsReleased: 0, recurringReminders: 0, pricingRulesEvaluated: 0, pricesUpdated: 0,
      qualityAlertsCreated: 0, escrowReminders: 0, errors: 0 }
    try {
      const holds = await releaseExpiredV4Reservations()
      result.reservationsReleased = holds.released
      result.errors += holds.errors
    }
    catch {
      result.errors++
    }
    try {
      const reminders = await issueV4RecurringReminders()
      result.recurringReminders = reminders.issued
      result.errors += reminders.errors
    }
    catch {
      result.errors++
    }
    try {
      const pricing = await runV4SellerPricingRules()
      result.pricingRulesEvaluated = pricing.evaluated
      result.pricesUpdated = pricing.repriced
      result.errors += pricing.errors
    }
    catch {
      result.errors++
    }
    try {
      const quality = await collectV4QualityAlerts()
      result.qualityAlertsCreated = quality.created
      result.errors += quality.errors
    }
    catch {
      result.errors++
    }
    try {
      const sync = await syncDueSuppliers(2)
      result.suppliersSynced = sync.processed
      result.errors += sync.errors
    }
    catch {
      result.errors++
    }
    try {
      const alerts = await processMarketSearchAlerts()
      result.searchAlerts = alerts.sent
    }
    catch {
      result.errors++
    }
    try {
      const resultPremium = await processPremiumMaintenance()
      result.premiumReminders = resultPremium.notices
      result.promotionsExpired = resultPremium.expired
    }
    catch {
      result.errors++
    }
    // Bảo vệ Buyer: nhắc 24 giờ trước deadline (mỗi đơn tối đa một lần).
    // Không quyết toán, không gọi ngân hàng; thông báo là best-effort.
    const upcoming = await MarketOrder.find({ status: "DELIVERED", paymentStatus: "CHARGED",
      reviewDeadlineAt: { $gt: now, $lte: new Date(now.getTime() + 86400000) },
      escrowReminderSentAt: { $exists: false } }).sort({ reviewDeadlineAt: 1 }).limit(20)
      .select("_id buyerId reviewDeadlineAt").lean()
    for (const row of upcoming) {
      try {
        const locked = await MarketOrder.updateOne({ _id: row._id, status: "DELIVERED", paymentStatus: "CHARGED",
          escrowReminderSentAt: { $exists: false }, reviewDeadlineAt: { $gt: new Date() } },
          { $set: { escrowReminderSentAt: new Date() } })
        if (!locked.modifiedCount) continue
        await createForUser(row.buyerId, { type: "order", title: "Marketplace: sắp hết hạn bảo vệ giao dịch",
          content: `Bạn còn dưới 24 giờ để kiểm tra tài nguyên và mở khiếu nại nếu có lỗi. Hạn: ${row.reviewDeadlineAt?.toLocaleString("vi-VN")}.`,
          link: `/customer/orders/${row._id}` })
        result.escrowReminders++
      } catch { result.errors++ }
    }
    // Limit each batch so a single web request cannot occupy the server indefinitely.
const delivered = await MarketOrder.find({ status: "DELIVERED", paymentStatus: "CHARGED",
      reviewDeadlineAt: { $lte: now } }).sort({ reviewDeadlineAt: 1 }).limit(20).select("_id").lean()
    for (const o of delivered) {
      try {
        const r = await settleMarketOrder(String(o._id))
        if (r.settled)
          result.settled++
      }
      catch {
        result.errors++
      }
    }
const overdue = await MarketOrder.find({ status: "AWAITING_SELLER", paymentStatus: "RESERVED", deliveredQuantity: { $in: [0, null] },
      deadlineAt: { $lte: now } }).sort({ deadlineAt: 1 }).limit(20).select("_id").lean()
    for (const o of overdue) {
      try {
const lock = await MarketOrder.findOneAndUpdate({ _id: o._id, status: "AWAITING_SELLER", paymentStatus: "RESERVED",
          deliveredQuantity: { $in: [0, null] }, deadlineAt: { $lte: now } }, { $set: { status: "PROCESSING" } }, { new: true })
        if (!lock)
          continue
        const released = await releaseBalanceReservationAtomic(lock.buyerId, lock.total, lock.referenceId)
await MarketOrder.updateOne({ _id: lock._id, status: "PROCESSING" }, { $set: { status: released ? "CANCELLED" : "RECONCILING",
          paymentStatus: released ? "RELEASED" : "RESERVED" } })
        if (released)
          result.cancelled++
        else
          result.errors++
      }
      catch {
        result.errors++
      }
    }
    // A partially handed-over order is NOT an unfulfilled order. Never release
    // all escrow automatically: doing so could give Buyer free delivered goods.
    // Move to Admin reconciliation; only a transaction may capture supplied units
    // and release the remaining hold.
    const partialOverdue = await MarketOrder.find({
      deliveryMode: "MANUAL", status: "AWAITING_SELLER",
      paymentStatus: "RESERVED", deliveredQuantity: { $gt: 0 }, deadlineAt: { $lte: now }
    })
      .sort({ deadlineAt: 1 }).limit(20).select("_id").lean()
    for (const o of partialOverdue) {
      try {
        await MarketOrder.updateOne({
          _id: o._id, status: "AWAITING_SELLER", paymentStatus: "RESERVED",
          deliveredQuantity: { $gt: 0 }, deadlineAt: { $lte: now }
        }, { $set: { status: "RECONCILING" } })
      }
      catch {
        result.errors++
      }
    }
    const pendingPayments = await MarketOrder.find({
      status: "PENDING_PAYMENT", paymentStatus: { $in: ["PENDING", "RESERVED"] },
      createdAt: { $lte: new Date(Date.now() - 300000) }
    }).sort({ createdAt: 1 }).limit(10).select("_id").lean()
    for (const o of pendingPayments) {
      try {
        await recoverPendingMarketCheckout(String(o._id))
      }
      catch {
        result.errors++
      }
    }
    const localPending = await MarketOrder.find({
      deliveryMode: { $in: ["INSTANT_STOCK", "MANUAL"] },
      status: { $in: ["PROCESSING", "RECONCILING", "PENDING_PAYMENT"] }, paymentStatus: "RESERVED",
      updatedAt: { $lte: new Date(Date.now() - 120000) }
    }).sort({ updatedAt: 1 }).limit(12).select("_id").lean()
    for (const o of localPending) {
      try {
        const r = await recoverMarketDelivery(String(o._id))
        if (r.status === "DELIVERED")
          result.recovered++
      }
      catch {
        result.errors++
      }
    }
const apiOrders = await MarketOrder.find({ deliveryMode: "SUPPLIER_API", status: "PROCESSING",
      paymentStatus: "RESERVED" }).sort({ createdAt: 1 }).limit(8).select("_id").lean()
    for (const o of apiOrders) {
      try {
        const r = await processSupplierOrder(String(o._id))
        if (r.status === "DELIVERED")
          result.apiDelivered++
        if (r.status === "RECONCILING")
          result.apiReconciliation++
      }
      catch {
        result.errors++
      }
    }
    return NextResponse.json({ ok: true, ...result })
  }
  catch {
    return NextResponse.json({ error: "Worker execution failed; check server logs" }, { status: 503 })
  }
}

/** Marketplace 4.0 scheduled upkeep. Every cycle is bounded; worker never charges buyers. */
import { withMarketTransaction } from "@/features/marketplace/finance"
import { MarketStock, MarketProduct, MarketOrder } from "@/features/marketplace/models"
import { getExtraFlags } from "@/features/marketplace/extension-guards"
import { createForUser } from "@/services/notification.service"
import { MarketStockReservation, MarketStockBatch, MarketRecurringPlan, MarketRecurringRun, MarketPricingRule, MarketOperationAudit,
  MarketAutomationNotice, MarketCategoryPolicy, MarketQualityAlert } from "@/features/marketplace/v4-models"
import { nextRecurringDate } from "@/features/marketplace/v4-policy.mjs"
/** Expired holds are always released, including when the feature switch has been disabled. */
/** Hết hạn giữ kho: giải phóng hàng còn bán được, giữ nguyên lô đã cách ly. */
export async function releaseExpiredV4Reservations(limit = 25) {
  const candidates = await MarketStockReservation.find({ status: "HELD", expiresAt: { $lte: new Date() } })
    .sort({ expiresAt: 1 }).limit(limit).select("_id").lean()
  let released = 0, errors = 0
  for (const candidate of candidates) {
    try {
      const updated = await withMarketTransaction(async (session) => {
const r = await MarketStockReservation.findOneAndUpdate({ _id: candidate._id, status: "HELD", expiresAt: { $lte: new Date() } },
          { $set: { status: "EXPIRED" } }, { new: true, session })
        if (!r)
          return false
        const rows = await MarketStock.find({ reservationId: r._id, status: "RESERVED" }).select("batchId").session(session)
        await MarketStock.updateMany({ reservationId: r._id, status: "RESERVED" }, { $set: { status: "AVAILABLE" }, $unset: { reservationId: 1 } }, { session })
        const batches = [...new Set(rows.map(x => x.batchId && String(x.batchId)).filter(Boolean))]
        if (batches.length) {
          const quarantined = await MarketStockBatch.find({ _id: { $in: batches }, status: "QUARANTINED" }).select("_id").session(session)
          if (quarantined.length)
            await MarketStock.updateMany({
              _id: { $in: rows.filter(x => quarantined.some(b => String(b._id) === String(x.batchId))).map(x => x._id) },
              status: "AVAILABLE"
            }, { $set: { status: "DISABLED", batchQuarantined: true } }, { session })
        }
        return true
      })
      if (updated)
        released++
    }
    catch {
      errors++
    }
  }
  return { released, errors }
}
/** Creates a reminder only. No wallet mutation, no scheduled purchase, no automatic debit. */
/** Nhắc kỳ mua: tạo nhắc nhở, tuyệt đối không tự trừ ví Buyer. */
export async function issueV4RecurringReminders(limit = 25) {
  const flags = await getExtraFlags()
  if (!flags.recurringPurchases)
    return { issued: 0, errors: 0 }
  const due = await MarketRecurringPlan.find({ status: "ACTIVE", nextAt: { $lte: new Date() } })
    .sort({ nextAt: 1 }).limit(limit).select("_id").lean()
  let issued = 0, errors = 0
  for (const item of due) {
    try {
      const r = await withMarketTransaction(async (session) => {
        const p = await MarketRecurringPlan.findOne({ _id: item._id, status: "ACTIVE", nextAt: { $lte: new Date() } }).session(session)
        if (!p)
          return null
        const dueAt = p.nextAt
        const now = new Date()
const updated = await MarketRecurringPlan.updateOne({ _id: p._id, status: "ACTIVE", nextAt: dueAt },
          { $set: { nextAt: nextRecurringDate(now, p.intervalDays) } }, { session })
        if (updated.modifiedCount !== 1)
          return null
        const run = await MarketRecurringRun.create([{
          planId: p._id, buyerId: p.buyerId, productId: p.productId,
          quantity: p.quantity, dueAt, status: "DUE"
        }], { session })
        return { id: String(run[0]._id), buyerId: p.buyerId }
      })
      if (r) {
        issued++
        void createForUser(r.buyerId, {
          type: "system", title: "Đến kỳ mua tài nguyên MMO",
          content: "Xem giá hiện tại và chủ động thanh toán nếu vẫn muốn mua.", link: "/customer/marketplace/v4"
        }).catch(() => { })
      }
    }
    catch {
      errors++
    }
  }
  return { issued, errors }
}
/** Seller opt-in automation only. Admin risk signals never auto-ban or auto-charge. */
export async function runV4SellerPricingRules(limit = 20) {
  const flags = await getExtraFlags()
  if (!flags.sellerAutomation)
    return { evaluated: 0, repriced: 0, errors: 0 }
  const since = new Date(Date.now() - 12 * 3600000)
  const rules = await MarketPricingRule.find({ active: true, lastEvaluatedAt: { $not: { $gte: since } } })
    .sort({ lastEvaluatedAt: 1 }).limit(limit).select("_id").lean()
  let evaluated = 0, repriced = 0, errors = 0
  for (const item of rules) {
    try {
      const result = await withMarketTransaction(async (session) => {
        const r = await MarketPricingRule.findOneAndUpdate({
          _id: item._id, active: true,
          lastEvaluatedAt: { $not: { $gte: since } }
        }, { $set: { lastEvaluatedAt: new Date() } }, { session, new: true })
        if (!r)
          return "SKIP"
        const product = await MarketProduct.findOne({
          _id: r.productId, storeId: r.storeId,
          status: "ACTIVE", deliveryMode: { $in: ["INSTANT_STOCK", "MANUAL"] }
        }).session(session)
        if (!product)
          return "EVALUATED"
        // Never silently override a price while a scheduled discount is in effect.
        const instant = new Date()
        if (product.salePrice && product.saleStartsAt && product.saleEndsAt && product.saleStartsAt <= instant && product.saleEndsAt > instant)
          return "EVALUATED"
        const available = product.deliveryMode === "INSTANT_STOCK"
          ? await MarketStock.countDocuments({ productId: product._id, status: "AVAILABLE" }).session(session) : 0
        if (product.deliveryMode !== "INSTANT_STOCK" || available >= r.stockBelow ||
          r.targetPrice === product.price || r.minPrice > r.targetPrice || r.maxPrice < r.targetPrice)
          return "EVALUATED"
        if (r.mode === "SUGGEST") {
          await MarketAutomationNotice.create([{
            ruleId: r._id, storeId: r.storeId, productId: r.productId,
            message: `Kho còn ${available} đơn vị; gợi ý giá ${r.targetPrice.toLocaleString("vi-VN")}đ (cần Seller xác nhận).`
          }], { session })
          return "EVALUATED"
        }
        const change = await MarketProduct.updateOne({
          _id: product._id, storeId: r.storeId, price: product.price,
          status: "ACTIVE"
        }, { $set: { price: r.targetPrice } }, { session })
        if (change.modifiedCount !== 1)
          return "EVALUATED"
        await MarketOperationAudit.create([{
          storeId: r.storeId, actorId: r.createdBy, entityType: "PRODUCT", entityId: product._id,
          action: "AUTO_REPRICE", before: { price: product.price }, after: { price: r.targetPrice, ruleId: String(r._id) }
        }], { session })
        return "REPRICED"
      })
      if (result !== "SKIP")
        evaluated++
      if (result === "REPRICED")
        repriced++
    }
    catch {
      errors++
    }
  }
  return { evaluated, repriced, errors }
}
/** Category-level advisory rules. Deduplicated per product/day or order; no financial actions. */
export async function collectV4QualityAlerts(limit = 50) {
  if (!(await getExtraFlags()).qualityPolicies)
    return { created: 0, errors: 0 }
  const policies = await MarketCategoryPolicy.find({ enabled: true }).limit(100).lean()
  let created = 0, errors = 0
  const today = new Date().toISOString().slice(0, 10)
  for (const policy of policies) {
    try {
      if (policy.lowStockThreshold > 0) {
const products = await MarketProduct.find({ category: policy.category, status: "ACTIVE", deliveryMode: "INSTANT_STOCK" }).select("_id storeId name").limit(limit).lean()
        for (const p of products) {
          const available = await MarketStock.countDocuments({ productId: p._id, status: "AVAILABLE" })
          if (available >= policy.lowStockThreshold)
            continue
          const key = `low:${p._id}:${today}`
          const up = await MarketQualityAlert.updateOne({ dedupeKey: key }, {
            $setOnInsert: {
              dedupeKey: key, category: policy.category,
entityId: p._id, kind: "LOW_STOCK", message: `Kho sản phẩm ${p.name} còn ${available} tài nguyên (ngưỡng ${policy.lowStockThreshold}).`, status: "OPEN"
            }
          }, { upsert: true })
          if (up.upsertedCount)
            created++
        }
      }
      const since = new Date(Date.now() - Math.max(1, policy.overdueAlertHours) * 3600000)
const overdue = await MarketOrder.find({ status: "AWAITING_SELLER", deliveryMode: "MANUAL", deadlineAt: { $lte: since } }).select("_id productId").limit(limit).lean()
      if (overdue.length) {
        const products = await MarketProduct.find({ _id: { $in: overdue.map(o => o.productId) }, category: policy.category }).select("_id").lean()
        const allowed = new Set(products.map(p => String(p._id)))
        for (const o of overdue.filter(x => allowed.has(String(x.productId)))) {
          const key = `overdue:${o._id}`
          const up = await MarketQualityAlert.updateOne({ dedupeKey: key }, {
            $setOnInsert: {
              dedupeKey: key, category: policy.category,
              entityId: o._id, kind: "OVERDUE", message: `Đơn ${o._id} giao chậm so với chính sách danh mục.`, status: "OPEN"
            }
          }, { upsert: true })
          if (up.upsertedCount)
            created++
        }
      }
    }
    catch {
      errors++
    }
  }
  return { created, errors }
}

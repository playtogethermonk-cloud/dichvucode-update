/**
 * VNHost Marketplace V4.3 — DRY RUN DEFAULT, NON-PRODUCTION ONLY.
 * An toàn: chỉ ghi staging khi có cả --apply và biến môi trường xác nhận.
 * Đơn giao quá 7 ngày luôn cần đối soát riêng, KHÔNG ghi deadline để worker tự quyết toán.
 * Chạy sau khi triển khai code V4.3 trên staging, trong lúc tạm dừng worker.
 */
import mongoose from "mongoose"
import { randomUUID } from "node:crypto"
import { connectDB } from "../src/lib/db"
import { MarketOrder } from "../src/features/marketplace/models"
import { MarketSettings, MarketSettlement } from "../src/features/marketplace/finance-models"
import { MarketEscrowMigrationAudit, MarketEscrowMigrationRun } from "../src/features/marketplace/escrow-migration-models"
import { DEFAULT_ESCROW_HOURS, escrowDeadline, ESCROW_POLICY_VERSION } from "../src/features/marketplace/escrow-policy.mjs"

const APPLY_FLAG = "--apply"
const ACK_FLAG = "--ack=I_REVIEWED_STAGING_ESCROW_REPORT"
const apply = process.argv.includes(APPLY_FLAG)
const now = new Date()
const runId = randomUUID()
const missing = { $exists: false } as const

async function main() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI phải được cung cấp trực tiếp qua môi trường, không lấy từ .env nguồn")
  if (process.env.NODE_ENV === "production" || /production|prod/i.test(process.env.MONGODB_URI.split("?")[0]))
    throw new Error("Không kết nối môi trường production")
  await connectDB()
  const name = mongoose.connection.name || ""
  if (!/(^|[-_])(test|staging|development|dev)($|[-_])/i.test(name))
    throw new Error("Chỉ cho phép database test/staging/dev, không dùng production")
  if (apply && (process.env.MARKETPLACE_ESCROW_V43_ALLOW_STAGING_WRITE !== "true" || !process.argv.includes(ACK_FLAG)))
    throw new Error(`Thiếu MARKETPLACE_ESCROW_V43_ALLOW_STAGING_WRITE=true hoặc ${ACK_FLAG}`)
  const [settings, candidates] = await Promise.all([
    MarketSettings.findOne({ key: "global" }).lean(),
    MarketOrder.find({ status: { $in: ["PENDING_PAYMENT", "AWAITING_SELLER", "PROCESSING", "RECONCILING", "DELIVERED", "DISPUTED"] },
      paymentStatus: { $in: ["PENDING", "RESERVED", "CHARGED"] },
      $or: [{ escrowHours: missing }, { reviewDeadlineAt: missing }] })
      .select("_id status paymentStatus deliveredAt escrowHours reviewDeadlineAt")
      .sort({ createdAt: 1 }).lean(),
  ])
  const outcome = { runId, mode: apply ? "APPLY_STAGING" : "DRY_RUN", database: name,
    settingsVersion: settings?.escrowPolicyVersion ?? "legacy", legacyHours: settings?.reviewHours ?? null,
    pendingUndelivered: 0, safelyMigratable: 0, disputed: 0, olderThanSevenDaysNeedsManualReview: 0,
    alreadySettledExcluded: 0, migrated: 0, skippedDueToRace: 0 }
  const eligible: typeof candidates = []
  for (const o of candidates) {
    if (await MarketSettlement.exists({ orderId: o._id })) { outcome.alreadySettledExcluded++; continue }
    if (!o.deliveredAt || o.paymentStatus !== "CHARGED") {
      outcome.pendingUndelivered++
      if (!o.deliveredAt && o.paymentStatus !== "CHARGED" && !o.escrowHours) eligible.push(o)
      continue
    }
    if (o.status === "DISPUTED") outcome.disputed++
    const target = escrowDeadline(new Date(o.deliveredAt), DEFAULT_ESCROW_HOURS)
    if (target.getTime() <= now.getTime()) { outcome.olderThanSevenDaysNeedsManualReview++; continue }
    // Do not shorten preexisting verified deadlines.
    if (o.reviewDeadlineAt && new Date(o.reviewDeadlineAt).getTime() > target.getTime()) continue
    outcome.safelyMigratable++
    eligible.push(o)
  }
  if (!apply) {
    console.log(JSON.stringify(outcome, null, 2))
    console.log("DRY RUN — chưa cập nhật dữ liệu; đối soát thủ công tất cả đơn quá 7 ngày trước khi bật worker")
    return
  }
  const operator = (process.env.MARKETPLACE_ESCROW_V43_OPERATOR || "").trim()
  if (!/^[\p{L}\p{N} _.-]{3,100}$/u.test(operator))
    throw new Error("Đặt MARKETPLACE_ESCROW_V43_OPERATOR với định danh người vận hành staging (3–100 ký tự)")
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("Staging phải là MongoDB replica set có transaction")
  for (const o of eligible) {
    const session = await mongoose.startSession()
    try {
      await session.withTransaction(async () => {
        const current = await MarketOrder.findById(o._id).session(session)
        if (!current || !["PENDING_PAYMENT", "AWAITING_SELLER", "PROCESSING", "RECONCILING", "DELIVERED", "DISPUTED"].includes(current.status) ||
            !["PENDING", "RESERVED", "CHARGED"].includes(current.paymentStatus) ||
            await MarketSettlement.exists({ orderId: current._id }).session(session)) { outcome.skippedDueToRace++; return }
        const newDeadline = current.deliveredAt && current.paymentStatus === "CHARGED" ?
          escrowDeadline(current.deliveredAt, DEFAULT_ESCROW_HOURS) : undefined
        if (newDeadline && newDeadline.getTime() <= Date.now()) { outcome.skippedDueToRace++; return }
        // No scope change to disputes/refunds/financial balances.
        const oldDeadlineAt = current.reviewDeadlineAt
        const oldHours = current.escrowHours
        if (oldDeadlineAt && newDeadline && oldDeadlineAt.getTime() > newDeadline.getTime()) { outcome.skippedDueToRace++; return }
        current.escrowHours = DEFAULT_ESCROW_HOURS
        if (newDeadline) current.reviewDeadlineAt = newDeadline
        await current.save({ session })
        await MarketEscrowMigrationAudit.create([{ orderId: current._id, runId, oldDeadlineAt,
          newDeadlineAt: newDeadline, oldHours, newHours: DEFAULT_ESCROW_HOURS }], { session })
        outcome.migrated++
      }, { writeConcern: { w: "majority" }, readConcern: { level: "snapshot" } })
    } finally { await session.endSession() }
  }
  // V4.2 settings -> version 2 (168 hours), but never overwrite a V4.3 Admin override.
  await MarketSettings.updateOne({ key: "global", escrowPolicyVersion: { $ne: ESCROW_POLICY_VERSION } },
    { $set: { reviewHours: DEFAULT_ESCROW_HOURS, escrowPolicyVersion: ESCROW_POLICY_VERSION } })
  await MarketEscrowMigrationRun.create({
    runId, operator, database: name, previousGlobalHours: settings?.reviewHours,
    previousPolicyVersion: settings?.escrowPolicyVersion, migratedOrders: outcome.migrated,
    flaggedForManualReview: outcome.olderThanSevenDaysNeedsManualReview,
  })
  console.log(JSON.stringify(outcome, null, 2))
  console.log("Áp dụng staging xong. Chưa chạy worker và chưa xử lý các đơn quá 7 ngày; phải đối soát từng đơn.")
}
main().catch(error => { console.error("V4.3 migration ERROR:", error.message); process.exitCode = 1 })
  .finally(async () => { await mongoose.disconnect().catch(() => {}) })

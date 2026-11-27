/**
 * P23 READ-ONLY staging auditor for the SMM wallet/order/dispatch lifecycle.
 * Usage: SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY SMM_AUDIT_LIMIT=100 \
 *   node --import tsx scripts/smm-p23-staging-ledger-preflight.ts
 * Never creates indexes, settles funds, touches providers, or exports customer data.
 */
import mongoose, { Types } from "mongoose"
import { connectDB } from "../src/lib/db"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmDispatchAttempt } from "../src/models/smm-dispatch-attempt.model"
import { SmmDispatchReview } from "../src/models/smm-dispatch-review.model"
import { User } from "../src/models/user.model"
import { smmFinanceQaAllowed } from "../src/lib/smm/staging-finance"
import { auditSmmQaLedger, type QaAuditReservation } from "../src/lib/smm/staging-ledger-audit"

async function main(): Promise<void> {
  if (process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" ||
      process.env.NODE_ENV !== "development" || !process.env.MONGODB_URI) {
    throw new Error("Chỉ cho phép kiểm toán READ-ONLY trên môi trường development/staging đã xác nhận")
  }
  const rawLimit = process.env.SMM_AUDIT_LIMIT || "100"
  const limit = Number(rawLimit)
  if (!/^\d{1,3}$/.test(rawLimit) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("SMM_AUDIT_LIMIT phải trong khoảng 1..100")
  }
  const after = process.env.SMM_AUDIT_AFTER_ID || ""
  if (after && !/^[a-f\d]{24}$/i.test(after)) throw new Error("SMM_AUDIT_AFTER_ID không hợp lệ")
  // Loading Mongoose models must not create collections/indexes during an audit.
  mongoose.set("autoIndex", false)
  mongoose.set("autoCreate", false)
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !smmFinanceQaAllowed({
    nodeEnv: process.env.NODE_ENV,
    smmMode: process.env.SMM_MODE,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: db?.databaseName,
  })) throw new Error("Cấu hình QA không an toàn hoặc đang kết nối sai database staging")
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName) throw new Error("Kiểm toán snapshot yêu cầu MongoDB replica set staging")
  // Inspect uniqueness guarantees without fixing any index in this read-only command.
  for (const spec of [
    { collection: "smm_orders", keys: ["userId", "clientIdempotencyKey"] },
    { collection: "smm_wallet_operations", keys: ["businessKey"] },
    { collection: "smm_dispatch_attempts", keys: ["orderId"] },
    { collection: "smm_dispatch_reviews", keys: ["orderId"] },
  ]) {
    const indexes = await db.collection(spec.collection).listIndexes().toArray()
    const found = indexes.some(idx => idx.unique === true &&
      Object.keys(idx.key).length === spec.keys.length &&
      spec.keys.every((key, position) => Object.keys(idx.key)[position] === key && idx.key[key] === 1))
    if (!found) throw new Error(`Thiếu unique index QA: ${spec.collection}(${spec.keys.join(",")})`)
  }

  const session = await mongoose.startSession()
  try {
    const report = await session.withTransaction(async () => {
      const filter = { qaSandbox: true, ...(after ? { _id: { $gt: new Types.ObjectId(after) } } : {}) }
      const rows = await SmmOrder.find(filter).sort({ _id: 1 }).limit(limit + 1).session(session).lean()
      const scanned = rows.slice(0, limit)
      const byCode: Record<string, number> = {}
      let mismatched = 0
      const sampleOrderIds: string[] = []
      for (const order of scanned) {
        // MongoDB sessions must not run parallel operations in the same transaction.
        const operations = await SmmWalletOperation.find({ orderId: order._id }).session(session)
          .select("kind amountVnd status orderId userId businessKey").limit(31).lean()
        const attempt = await SmmDispatchAttempt.findOne({ orderId: order._id }).session(session)
          .select("phase supplierRequestSent workerState workerClaimToken workerClaimedAt attemptToken orderId userId providerId").lean()
        const review = await SmmDispatchReview.findOne({ orderId: order._id }).session(session)
          .select("state decision proposedBy approvedBy attemptToken orderId").lean()
        const key = String(order._id)
        const wallet = await User.collection.findOne({ _id: order.userId }, {
          projection: { money: 1, reservedMoney: 1, [`balanceReservations.${key}`]: 1 }, session,
        })
        const reservations = wallet?.balanceReservations as Record<string, { amount: number; status: string }> | undefined
        const reservation: QaAuditReservation = reservations?.[key] ?? null
        const identity = { orderId: key, userId: String(order.userId), providerId: String(order.providerId) }
        const journal = operations.map(op => ({
          kind: op.kind, amountVnd: op.amountVnd, status: op.status,
          orderId: String(op.orderId), userId: String(op.userId), businessKey: op.businessKey,
        }))
        const dispatch = attempt ? {
          phase: attempt.phase, supplierRequestSent: attempt.supplierRequestSent,
          workerState: attempt.workerState, workerClaimToken: attempt.workerClaimToken,
          workerClaimedAt: attempt.workerClaimedAt, attemptToken: attempt.attemptToken,
          orderId: String(attempt.orderId), userId: String(attempt.userId), providerId: String(attempt.providerId),
        } : null
        const approval = review ? {
          state: review.state, decision: review.decision, attemptToken: review.attemptToken,
          orderId: String(review.orderId),
          proposedBy: String(review.proposedBy),
          approvedBy: review.approvedBy ? String(review.approvedBy) : null,
        } : null
        const errors = auditSmmQaLedger(order, journal, reservation, dispatch, approval, identity)
        if (operations.length === 31) errors.push("JOURNAL_TOO_MANY_ROWS")
        if (!wallet) errors.push("MISSING_WALLET_OWNER")
        else if (!Number.isSafeInteger(wallet.money) || !Number.isSafeInteger(wallet.reservedMoney) ||
          wallet.money < 0 || wallet.reservedMoney < 0 || wallet.reservedMoney > wallet.money) {
          errors.push("INVALID_WALLET_BALANCE")
        }
        if (errors.length) {
          mismatched += 1
          if (sampleOrderIds.length < 10) sampleOrderIds.push(key)
          for (const code of new Set(errors)) byCode[code] = (byCode[code] ?? 0) + 1
        }
      }
      return {
        inspected: scanned.length, mismatched, byCode, sampleOrderIds,
        nextCursor: rows.length > limit ? String(scanned.at(-1)?._id ?? "") : null,
        readOnly: true as const, productionWrites: false as const,
      }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" })
    if (!report) throw new Error("Không lấy được kết quả kiểm toán snapshot")
    console.log(JSON.stringify(report, null, 2))
    if (report.mismatched) process.exitCode = 2
    // nextCursor means there are more QA orders; run again to cover the next page.
  } finally { await session.endSession() }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Kiểm toán staging thất bại")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })

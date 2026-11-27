/**
 * P34 staging-only recovery console. --inspect is a read-only snapshot report;
 * --quarantine ORDER_ID is an EXPLICIT, one-order transaction after separate ack.
 * No scheduler, automatic retry, provider HTTP or production checkout.
 *
 * READ-ONLY: SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY npm run smm:worker:recovery:staging -- --inspect
 * WRITE: SMM_P34_MANUAL_QUARANTINE_ACK=STAGING_P34_ONE_ORDER_OK \
 *        npm run smm:worker:recovery:staging -- --quarantine ORDER_ID
 * Both require isolated QA database, NODE_ENV=development, SMM_MODE=mock,
 * SMM_CHECKOUT_ENABLED=false, SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT,
 * SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT and matching staging DB name.
 * The WRITE mode ALSO requires the P27 one-shot worker acknowledgment.
 */
import mongoose, { Types } from "mongoose"
import { connectDB } from "../src/lib/db"
import { smmFinanceQaAllowed } from "../src/lib/smm/staging-finance"
import { smmQaWorkerRecoveryAssessment } from "../src/lib/smm/worker-recovery-evidence"
import { qaQuarantineStaleSmmWorkerClaim } from "../src/services/smm/dispatch-worker-qa.service"

const oid = (raw: string) => /^[a-f\d]{24}$/i.test(raw)

async function assertDatabase() {
  if (process.env.NODE_ENV !== "development" || process.env.SMM_MODE !== "mock" ||
      process.env.SMM_CHECKOUT_ENABLED !== "false" ||
      process.env.SMM_FINANCE_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      process.env.SMM_DISPATCH_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      !process.env.MONGODB_URI) throw new Error("P34 chỉ chấp nhận staging QA tách biệt")
  mongoose.set("autoIndex", false)
  mongoose.set("autoCreate", false)
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !smmFinanceQaAllowed({
    nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: db.databaseName,
  })) throw new Error("P34 đang kết nối sai MongoDB staging")
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName) throw new Error("P34 yêu cầu MongoDB replica set")
  return db
}

async function inspect() {
  if (process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY") {
    throw new Error("P34 inspect yêu cầu SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY")
  }
  const rawLimit = process.env.SMM_P34_WORKER_AUDIT_LIMIT ?? "25"
  if (!/^[1-9]\d?$/.test(rawLimit) || Number(rawLimit) > 50) {
    throw new Error("SMM_P34_WORKER_AUDIT_LIMIT phải trong khoảng 1..50")
  }
  const limit = Number(rawLimit)
  const cursor = process.env.SMM_P34_WORKER_AFTER_ID ?? ""
  if (cursor && !oid(cursor)) throw new Error("SMM_P34_WORKER_AFTER_ID không hợp lệ")
  const db = await assertDatabase()
  // Never create/repair indexes from a read-only audit. Refuse unguarded state.
  for (const { collection, keys } of [
    { collection: "smm_dispatch_attempts", keys: ["orderId"] },
    { collection: "smm_wallet_operations", keys: ["businessKey"] },
  ]) {
    const indexes = await db.collection(collection).listIndexes().toArray()
    const found = indexes.some(idx => idx.unique === true &&
      Object.keys(idx.key).length === keys.length &&
      keys.every((key, position) => Object.keys(idx.key)[position] === key && idx.key[key] === 1))
    if (!found) throw new Error(`Thiếu unique index QA ${collection}`)
  }
  const session = await mongoose.startSession()
  try {
    const report = await session.withTransaction(async () => {
      const filter = {
        workerState: "CLAIMED", // inspect even inconsistent phase; do not hide corrupt claims
        ...(cursor ? { _id: { $gt: new Types.ObjectId(cursor) } } : {}),
      }
      const claims = await db.collection("smm_dispatch_attempts")
        .find(filter, { session }).sort({ _id: 1 }).limit(limit + 1).toArray()
      const tally: Record<string, number> = {}
      const examples: Record<string, string[]> = {}
      const now = new Date()
      for (const attempt of claims.slice(0, limit)) {
        const order = await db.collection("smm_orders")
          .findOne({ _id: attempt.orderId, qaSandbox: true }, { session })
        let code = "MISSING_QA_ORDER"
        if (order) {
          const operations = await db.collection("smm_wallet_operations")
            .find({ orderId: order._id }, { session }).limit(9).toArray()
          const reserveRows = operations.filter(r => r.kind === "RESERVE")
          const settlementRows = operations.filter(r => r.kind !== "RESERVE")
          const key = String(order._id)
          const wallet = await db.collection("users").findOne({ _id: order.userId }, {
            projection: { money: 1, reservedMoney: 1, [`balanceReservations.${key}`]: 1 }, session,
          })
          const reservation = (wallet?.balanceReservations as Record<string, {amount: number;status: string}> | undefined)?.[key]
          const walletReservationMatches = Boolean(wallet && reservation &&
            Number.isSafeInteger(wallet.money) && Number.isSafeInteger(wallet.reservedMoney) &&
            wallet.money >= wallet.reservedMoney && wallet.reservedMoney >= order.reservedVnd &&
            reservation.status === "reserved" && reservation.amount === order.reservedVnd)
          code = smmQaWorkerRecoveryAssessment({
            now, orderId: key, userId: String(order.userId), providerId: String(order.providerId),
            attemptOrderId: String(attempt.orderId), attemptUserId: String(attempt.userId),
            attemptProviderId: String(attempt.providerId), attemptToken: attempt.attemptToken,
            attemptPhase: attempt.phase, workerState: attempt.workerState,
            workerClaimToken: attempt.workerClaimToken, workerClaimedAt: attempt.workerClaimedAt,
            workerFinalizedAt: attempt.workerFinalizedAt, resultRecordedAt: attempt.resultRecordedAt,
            supplierRequestSent: attempt.supplierRequestSent, qaSandbox: order.qaSandbox,
            orderStatus: order.status, hasUpstreamId: Boolean(order.upstreamOrderId),
            pollPausedForReview: Boolean(order.pollPausedForReview),
            nextProviderPollAt: order.nextProviderPollAt, reservedVnd: order.reservedVnd,
            chargedVnd: order.chargedVnd, refundedVnd: order.refundedVnd,
            walletReservationMatches,
            reserveRows: reserveRows.map(r => ({ orderId: String(r.orderId), userId: String(r.userId),
              businessKey: r.businessKey, kind: r.kind, status: r.status, amountVnd: r.amountVnd })),
            settlementRows: settlementRows.map(r => ({ orderId: String(r.orderId), userId: String(r.userId),
              businessKey: r.businessKey, kind: r.kind, status: r.status, amountVnd: r.amountVnd })),
          })
        }
        tally[code] = (tally[code] ?? 0) + 1
        if ((examples[code]?.length ?? 0) < 10) (examples[code] ??= []).push(String(attempt.orderId))
      }
      return {
        inspected: Math.min(limit, claims.length), byCode: tally, sampleOrderIdsByCode: examples,
        nextCursor: claims.length > limit ? String(claims[limit - 1]?._id) : null,
        readOnly: true, quarantined: 0, retried: 0, providerCalls: 0,
      }
    }, { readConcern: { level: "snapshot" }, readPreference: "primary" })
    if (!report) throw new Error("Không lấy được snapshot")
    console.log(JSON.stringify(report, null, 2))
    if ((report.byCode.EVIDENCE_MISMATCH ?? 0) || (report.byCode.MISSING_QA_ORDER ?? 0) ||
        (report.byCode.INVALID_CLAIM_TIME ?? 0)) process.exitCode = 2
  } finally { await session.endSession() }
}

async function main() {
  const mode = process.argv[2]
  if (mode === "--inspect" && process.argv.length === 3) return inspect()
  if (mode === "--quarantine" && process.argv.length === 4 && oid(process.argv[3] ?? "") &&
      process.env.SMM_P34_MANUAL_QUARANTINE_ACK === "STAGING_P34_ONE_ORDER_OK" &&
      process.env.SMM_DISPATCH_WORKER_QA_ENABLED === "STAGING_ONLY_I_ACCEPT" &&
      process.env.SMM_P27_WORKER_ACK === "STAGING_P27_WRITES_ARE_OK") {
    await assertDatabase()
    const result = await qaQuarantineStaleSmmWorkerClaim(process.argv[3])
    console.log(JSON.stringify({ ...result, mode: "ONE_ORDER_MANUAL_QUARANTINE", supplierCalls: 0 }))
    return
  }
  throw new Error("P34: dùng --inspect với READ_ONLY ack, hoặc --quarantine ORDER_ID với manual ack riêng")
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "P34 recovery failed")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })

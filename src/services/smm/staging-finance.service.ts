/**
 * QA ONLY: real MongoDB transactions against an isolated staging database.
 * NO tRPC/HTTP route imports this module. NO upstream API call exists here.
 * Never use this function against production users or wallets.
 */
import mongoose, { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { SmmService } from "@/models/smm-service.model"
import { SmmProvider } from "@/models/smm-provider.model"
import { SmmCustomerTier } from "@/models/smm-customer-tier.model"
import { User } from "@/models/user.model"
import { LogBalance } from "@/models/log.model"
import { calculateSmmQuote } from "@/lib/smm/core"
import { effectiveMarkupBps, type SmmCustomerTier as Tier } from "@/lib/smm/pricing"
import { normalizeSmmTargetLink } from "@/lib/smm/batch-plan"
import { smmFinanceQaAllowed, smmQaRequestFingerprint, smmQaSafeVnd, smmQaTerminalDecision, type SmmQaOutcome } from "@/lib/smm/staging-finance"

function oid(value: string): Types.ObjectId {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new Error("ID MongoDB không hợp lệ")
  return new Types.ObjectId(value)
}
function assertKey(key: string): void {
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(key)) throw new Error("Idempotency key phải dài 10–100 ký tự")
}
function balancePath(orderId: Types.ObjectId) { return `balanceReservations.${String(orderId)}` }

export async function assertStagingGate(): Promise<void> {
  if (process.env.NODE_ENV === "production" || process.env.SMM_MODE !== "mock" ||
      process.env.SMM_FINANCE_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      process.env.SMM_CHECKOUT_ENABLED === "true") {
    throw new Error("Chế độ QA tiền SMM đang bị khóa")
  }
  await connectDB()
  const name = mongoose.connection.db?.databaseName
  if (!smmFinanceQaAllowed({
    nodeEnv: process.env.NODE_ENV,
    smmMode: process.env.SMM_MODE,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: name,
  })) throw new Error("Database phải là staging/test tách biệt và đúng tên đã xác nhận")
  const db = mongoose.connection.db
  if (!db) throw new Error("MongoDB chưa kết nối")
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName) throw new Error("MongoDB không phải replica set")
  // Never depend on Mongoose's background autoIndex; unique indexes must EXIST before writing money.
  for (const req of [
    { name: "smm_orders", keys: ["userId", "clientIdempotencyKey"] },
    { name: "smm_wallet_operations", keys: ["businessKey"] },
  ]) {
    const indexes = await db.collection(req.name).listIndexes().toArray()
    if (!indexes.some(idx => idx.unique === true &&
      Object.keys(idx.key).join(",") === req.keys.join(",") && req.keys.every(k => idx.key[k] === 1))) {
      throw new Error(`Thiếu unique index ${req.name}: ${req.keys.join(",")}`)
    }
  }
}

interface QaReserveInput {
  userId: string
  serviceId: string
  targetLink: string
  quantity: number
  clientIdempotencyKey: string
  /** P26 QA-only fault injection. Never accepted by a public route. */
  qaAbortAfterLedgerWrite?: boolean
}
function publicOrder(row: {
  _id: unknown
  status: string
  reservedVnd: number
  chargedVnd: number
  refundedVnd: number
}) {
  return { orderId: String(row._id), status: row.status,
    reservedVnd: row.reservedVnd, chargedVnd: row.chargedVnd, refundedVnd: row.refundedVnd }
}
async function existingOrConflict(user: Types.ObjectId, key: string, fingerprint: string) {
  const row = await SmmOrder.findOne({ userId: user, clientIdempotencyKey: key }).lean()
  if (!row) return null
  if (!row.qaSandbox || row.requestFingerprint !== fingerprint) {
    throw new Error("Idempotency key đã dùng cho yêu cầu khác")
  }
  return publicOrder(row)
}

/** Reserve money and create ONE sandbox order as an all-or-nothing transaction. */
export async function qaReserveSmmOrder(input: QaReserveInput) {
  assertKey(input.clientIdempotencyKey)
  // Fault injection is available only during a separately acknowledged P26
  // staging smoke. Production, routes and other QA scripts never enable it.
  if (input.qaAbortAfterLedgerWrite &&
      (process.env.NODE_ENV !== "development" ||
       process.env.SMM_P26_ROLLBACK_PROBE_ACK !== "STAGING_P26_ROLLBACK_IS_OK")) {
    throw new Error("P26 rollback probe không được xác nhận")
  }
  const userId = oid(input.userId)
  const serviceId = oid(input.serviceId)
  const targetLink = normalizeSmmTargetLink(input.targetLink)
  const fingerprint = smmQaRequestFingerprint({ ...input, targetLink })
  await assertStagingGate()
  const earlier = await existingOrConflict(userId, input.clientIdempotencyKey, fingerprint)
  if (earlier) return { ...earlier, idempotent: true }
  const session = await mongoose.startSession()
  try {
    const output = await session.withTransaction(async () => {
      const previous = await SmmOrder.findOne({ userId, clientIdempotencyKey: input.clientIdempotencyKey }).session(session).lean()
      if (previous) {
        if (!previous.qaSandbox || previous.requestFingerprint !== fingerprint) throw new Error("Idempotency key đã dùng cho yêu cầu khác")
        return { ...publicOrder(previous), idempotent: true }
      }
      // Sequential reads within a MongoDB transaction: never Promise.all on the session.
      const service = await SmmService.findOne({ _id: serviceId, visible: true, available: true }).session(session).lean()
      if (!service || service.type !== "Default" || input.quantity < service.min || input.quantity > service.max) {
        throw new Error("Dịch vụ sandbox phải là Default hợp lệ, đã duyệt")
      }
      const provider = await SmmProvider.findOne({ _id: service.providerId, enabled: true }).session(session).lean()
      if (!provider) throw new Error("NCC sandbox không hoạt động")
      const userTier = await SmmCustomerTier.findOne({ userId }).session(session).select("tier").lean()
      const tier: Tier = userTier?.tier ?? "STANDARD"
      const markupBps = effectiveMarkupBps(provider.markupBps, tier, provider)
      const priceVnd = smmQaSafeVnd(calculateSmmQuote({
        sourceRatePerThousand: service.ratePerThousand,
        fxVndPerCurrency: provider.fxVndPerCurrency,
        quantity: input.quantity,
        markupBps,
      }))
      const orderId = new Types.ObjectId()
      const path = balancePath(orderId)
      const now = new Date()
      const updated = await User.findOneAndUpdate({
        _id: userId, banned: 0,
        [path]: { $exists: false },
        $expr: { $gte: [
          { $subtract: [{ $ifNull: ["$money", 0] }, { $ifNull: ["$reservedMoney", 0] }] },
          priceVnd,
        ] },
      }, {
        $inc: { reservedMoney: priceVnd },
        $set: { [path]: { amount: priceVnd, status: "reserved", createdAt: now, updatedAt: now } },
      }, { new: true, session, projection: { money: 1, reservedMoney: 1 } })
      if (!updated) throw new Error("Không đủ số dư khả dụng hoặc người dùng đã bị khóa")
      if (!Number.isSafeInteger(updated.money) || !Number.isSafeInteger(updated.reservedMoney) ||
          updated.money < 0 || updated.reservedMoney < 0 || updated.money < updated.reservedMoney) {
        throw new Error("Sổ ví VNHOST không phải số nguyên an toàn; rollback giao dịch")
      }
      await SmmOrder.create([{
        _id: orderId, userId, providerId: provider._id, serviceId,
        targetLink, quantity: input.quantity, clientIdempotencyKey: input.clientIdempotencyKey,
        requestFingerprint: fingerprint, qaSandbox: true, status: "RESERVED",
        reservedVnd: priceVnd, chargedVnd: 0, refundedVnd: 0,
        pricingSnapshot: { tier, markupBps, fxVndPerCurrency: provider.fxVndPerCurrency,
          ratePerThousand: service.ratePerThousand },
      }], { session })
      await SmmWalletOperation.create([{
        businessKey: `smm:${orderId}:RESERVE`, orderId, userId, kind: "RESERVE",
        amountVnd: priceVnd, status: "APPLIED",
      }], { session })
      // Force a rollback AFTER all three writes (User, Order, Journal). The
      // session abort must remove every artifact and restore reservedMoney.
      if (input.qaAbortAfterLedgerWrite) {
        throw new Error("P26_FORCED_ROLLBACK_AFTER_LEDGER")
      }
      return { orderId: String(orderId), status: "RESERVED", reservedVnd: priceVnd, chargedVnd: 0, refundedVnd: 0, idempotent: false }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (!output) throw new Error("Không xác định được kết quả giữ tiền")
    return output
  } catch (error) {
    // A concurrent transaction may win the unique key race; return only an identical request.
    const existing = await existingOrConflict(userId, input.clientIdempotencyKey, fingerprint)
    if (existing) return { ...existing, idempotent: true }
    throw error
  } finally { await session.endSession() }
}

type QaBalanceAction = "CAPTURE" | "RELEASE"
/** A sandbox CAPTURE is not evidence of actual supplier acceptance. */
export async function qaResolveSmmReservation(userIdRaw: string, orderIdRaw: string, action: QaBalanceAction) {
  await assertStagingGate()
  const userId = oid(userIdRaw)
  const orderId = oid(orderIdRaw)
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(async () => {
      const order = await SmmOrder.findOne({ _id: orderId, userId, qaSandbox: true }).session(session)
      if (!order) throw new Error("Không tìm thấy đơn sandbox")
      if (order.status !== "RESERVED") {
        if ((action === "CAPTURE" && ["PROCESSING", "COMPLETED", "PARTIAL", "CANCELED"].includes(order.status) && order.chargedVnd === order.reservedVnd) ||
          (action === "RELEASE" && order.status === "CANCELED" && order.chargedVnd === 0)) {
          return publicOrder(order)
        }
        throw new Error("Đơn đã có trạng thái khác, không thể quyết toán giữ tiền")
      }
      const amount = smmQaSafeVnd(order.reservedVnd)
      const path = balancePath(orderId)
      const status = action === "CAPTURE" ? "consumed" : "released"
      const update = action === "CAPTURE" ? { money: -amount, reservedMoney: -amount } : { reservedMoney: -amount }
      const user = await User.findOneAndUpdate({
        _id: userId, [`${path}.status`]: "reserved", [`${path}.amount`]: amount,
        reservedMoney: { $gte: amount }, ...(action === "CAPTURE" ? { money: { $gte: amount } } : {}),
      }, {
        $inc: update, $set: { [`${path}.status`]: status, [`${path}.updatedAt`]: new Date() },
      }, { new: true, session, projection: { money: 1, reservedMoney: 1 } })
      if (!user) throw new Error("Sổ giữ tiền không khớp, không được xử lý")
      if (!Number.isSafeInteger(user.money) || !Number.isSafeInteger(user.reservedMoney) ||
          user.money < 0 || user.reservedMoney < 0 || user.money < user.reservedMoney) {
        throw new Error("Số dư sau quyết toán không hợp lệ; rollback")
      }
      if (action === "CAPTURE") {
        await LogBalance.create([{ userId, moneyBefore: user.money + amount,
          moneyAfter: user.money, moneyChange: -amount, content: `SMM QA CAPTURE ${orderId}` }], { session })
      }
      await SmmWalletOperation.create([{
        businessKey: `smm:${orderId}:${action}`, orderId, userId, kind: action,
        amountVnd: amount, status: "APPLIED",
      }], { session })
      order.status = action === "CAPTURE" ? "PROCESSING" : "CANCELED"
      order.chargedVnd = action === "CAPTURE" ? amount : 0
      await order.save({ session })
      return publicOrder(order)
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (!result) throw new Error("Không xác định được kết quả quyết toán")
    return result
  } finally { await session.endSession() }
}

/** Terminal sandbox decision; any monetary refund is persisted once with the wallet and LogBalance. */
export async function qaFinishSmmOrder(userIdRaw: string, orderIdRaw: string, outcome: SmmQaOutcome, refundVnd: number) {
  await assertStagingGate()
  const userId = oid(userIdRaw)
  const orderId = oid(orderIdRaw)
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(async () => {
      const order = await SmmOrder.findOne({ _id: orderId, userId, qaSandbox: true }).session(session)
      if (!order) throw new Error("Không tìm thấy đơn sandbox")
      const expected = smmQaTerminalDecision(order.chargedVnd, outcome, refundVnd)
      if (order.status !== "PROCESSING") {
        if (order.status === expected.status && order.refundedVnd === expected.refundVnd) {
          return publicOrder(order)
        }
        throw new Error("Đơn đã quyết toán khác; cần đối soát thủ công")
      }
      if (expected.refundVnd > 0) {
        const user = await User.findOneAndUpdate({ _id: userId },
          { $inc: { money: expected.refundVnd } },
          { new: true, session, projection: { money: 1, reservedMoney: 1 } })
        if (!user) throw new Error("Không tìm thấy tài khoản để hoàn tiền")
        if (!Number.isSafeInteger(user.money) || !Number.isSafeInteger(user.reservedMoney) ||
            user.money < 0 || user.reservedMoney < 0 || user.money < user.reservedMoney) {
          throw new Error("Số dư sau hoàn tiền không hợp lệ; rollback")
        }
        await SmmWalletOperation.create([{
          businessKey: `smm:${orderId}:REFUND:terminal`, orderId, userId, kind: "REFUND",
          amountVnd: expected.refundVnd, status: "APPLIED",
        }], { session })
        await LogBalance.create([{ userId, moneyBefore: user.money - expected.refundVnd,
          moneyAfter: user.money, moneyChange: expected.refundVnd, content: `SMM QA REFUND ${orderId}` }], { session })
      }
      order.refundedVnd = expected.refundVnd
      order.status = expected.status
      await order.save({ session })
      return publicOrder(order)
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (!result) throw new Error("Không xác định được kết quả đơn")
    return result
  } finally { await session.endSession() }
}

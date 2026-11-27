/**
 * P45 production checkout: reserve first, persist one outbox row, send once later.
 * External supplier I/O must NEVER occur inside MongoDB withTransaction.
 */
import mongoose, { Types } from "mongoose"
import { randomUUID, createHash } from "node:crypto"
import { connectDB } from "@/lib/db"
import { calculateSmmQuote } from "@/lib/smm/core"
import { normalizeSmmTargetLink } from "@/lib/smm/batch-plan"
import { effectiveMarkupBps, type SmmCustomerTier as Tier } from "@/lib/smm/pricing"
import { assertLiveCheckoutConfig, assertLiveOrderAmount, assertLiveOrderKey,
  classifyLiveAddReply, classifyLiveTransportError, liveOrderFingerprint, type LiveDispatchDecision } from "@/lib/smm/live-dispatch"
import { SmmProvider } from "@/models/smm-provider.model"
import { SmmService } from "@/models/smm-service.model"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { SmmLiveDispatch } from "@/models/smm-live-dispatch.model"
import { SmmCustomerTier } from "@/models/smm-customer-tier.model"
import { User } from "@/models/user.model"
import { LogBalance } from "@/models/log.model"
import { sendLiveProviderWrite } from "./live-provider-write"
import { SmmTenantSpendWindow } from "@/models/smm-tenant-spend-window.model"
import { SmmTenantCheckout } from "@/models/smm-tenant-checkout.model"
import { SmmTenant } from "@/models/smm-tenant.model"
import { SmmTenantApiKey } from "@/models/smm-tenant-api-key.model"
import { SmmApiSpendWindow } from "@/models/smm-api-spend-window.model"
import { smmV2UtcDayStart } from "@/lib/smm/api-v2-live"

function oid(value: string) {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new Error("MongoDB ObjectId không hợp lệ")
  return new Types.ObjectId(value)
}
const publicOrder = (row: { _id: unknown; status: string; reservedVnd: number; chargedVnd: number; upstreamOrderId?: string | null; lastProviderStatus?: string | null; lastProviderPollAt?: Date | null; pollPausedForReview?: boolean; refundedVnd?: number }) =>
  ({ orderId: String(row._id), status: row.status, reservedVnd: row.reservedVnd,
    chargedVnd: row.chargedVnd, refundedVnd: row.refundedVnd ?? 0,
    upstreamOrderId: row.upstreamOrderId ?? null,
    lastProviderStatus: row.lastProviderStatus ?? null,
    lastProviderPollAt: row.lastProviderPollAt ?? null,
    pollPausedForReview: row.pollPausedForReview === true })
function reservationPath(orderId: Types.ObjectId) { return `balanceReservations.${String(orderId)}` }

export function assertP45ProductionConfigured(): void {
  assertLiveCheckoutConfig({ nodeEnv: process.env.NODE_ENV, mode: process.env.SMM_MODE,
    checkout: process.env.SMM_CHECKOUT_ENABLED, send: process.env.SMM_LIVE_SEND_ENABLED,
    allowlist: process.env.SMM_PROVIDER_HOST_ALLOWLIST, workerSecret: process.env.SMM_LIVE_WORKER_SECRET })
}

/** Require EXISTING unique indexes and a replica set before any production money write. */
export async function assertP45ProductionDatabase(requireApiDailyLimit = false) {
  assertP45ProductionConfigured()
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !(await db.admin().command({ hello: 1 })).setName) {
    throw new Error("P45 yêu cầu MongoDB replica set có transaction")
  }
  for (const [collection, fields] of [
    ["smm_orders", ["userId", "clientIdempotencyKey"]],
    ["smm_wallet_operations", ["businessKey"]],
    ["smm_live_dispatches", ["orderId"]],
    ...(requireApiDailyLimit ? [["smm_api_spend_windows", ["userId", "dayStart"]] as const] : []),
  ] as const) {
    const indexes = await db.collection(collection).listIndexes().toArray()
    if (!indexes.some(idx => idx.unique === true && !idx.partialFilterExpression && !idx.sparse &&
        Object.keys(idx.key).length === fields.length &&
        fields.every((field, index) => Object.keys(idx.key)[index] === field && idx.key[field] === 1))) {
      throw new Error(`Thiếu unique index P45: ${collection}(${fields.join(",")})`)
    }
  }
  const orderIndexes = await db.collection("smm_orders").listIndexes().toArray()
  if (!orderIndexes.some(idx => idx.unique === true && !idx.sparse &&
      idx.partialFilterExpression?.upstreamOrderId?.$type === "string" &&
      Object.keys(idx.key).length === 2 && idx.key.providerId === 1 && idx.key.upstreamOrderId === 1)) {
    throw new Error("Thiếu unique index providerId/upstreamOrderId chống trùng mã NCC")
  }
}

export async function reserveLiveSmmOrder(input: {
  userId: string; serviceId: string; targetLink: string; quantity: number
  expectedTotalVnd: number; clientIdempotencyKey: string
  /** For scoped reseller API only. Site checkout does not consume reseller quota. */
  apiDailyLimitVnd?: number
  /** Tenant-funded, separate API namespace; VNHOST User wallet remains sole source of money. */
  tenantId?: string
  tenantApiKeyId?: string
  tenantRequestId?: string
  tenantClientRef?: string
  tenantDailyLimitVnd?: number
}) {
  assertLiveOrderKey(input.clientIdempotencyKey)
  assertLiveOrderAmount(input.expectedTotalVnd)
  if (input.apiDailyLimitVnd !== undefined &&
      (!Number.isSafeInteger(input.apiDailyLimitVnd) || input.apiDailyLimitVnd < 1 ||
       input.apiDailyLimitVnd > 1_000_000_000_000)) {
    throw new Error("Cấu hình hạn mức ngày SMMv2 không hợp lệ")
  }
  const isTenant = input.tenantId !== undefined
  if (isTenant !== (input.tenantApiKeyId !== undefined) ||
      isTenant !== (input.tenantRequestId !== undefined) ||
      isTenant !== (input.tenantClientRef !== undefined) ||
      isTenant !== (input.tenantDailyLimitVnd !== undefined)) throw new Error("Thông tin tenant không đầy đủ")
  if (isTenant && (!/^[A-Za-z0-9_-]{10,100}$/.test(input.tenantRequestId!) ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(input.tenantClientRef!) ||
      !Number.isSafeInteger(input.tenantDailyLimitVnd) || input.tenantDailyLimitVnd! < 1 ||
      input.tenantDailyLimitVnd! > 1e12)) throw new Error("Thông tin checkout tenant không hợp lệ")
  if (isTenant && (process.env.SMM_CHILD_PANEL_ENABLED !== "true" ||
      process.env.SMM_CHILD_SAAS_ENABLED !== "true" ||
      process.env.SMM_CHILD_CHECKOUT_ENABLED !== "true")) throw new Error("Tenant checkout đang tắt")
  const tenantId = isTenant ? oid(input.tenantId!) : null
  const tenantApiKeyId = isTenant ? oid(input.tenantApiKeyId!) : null
  const userId = oid(input.userId)
  const serviceId = oid(input.serviceId)
  const targetLink = normalizeSmmTargetLink(input.targetLink)
  const baseFingerprint = liveOrderFingerprint({ ...input, targetLink })
  const fingerprint = tenantId ? createHash("sha256").update(JSON.stringify([
    baseFingerprint, String(tenantId), input.tenantRequestId, input.tenantClientRef,
  ])).digest("hex") : baseFingerprint
  const legacyFingerprint = liveOrderFingerprint({ userId: input.userId, serviceId: input.serviceId,
    targetLink, quantity: input.quantity })
  const matchingRequest = (row: { qaSandbox: boolean; requestFingerprint?: string; reservedVnd: number }) =>
    !row.qaSandbox && (row.requestFingerprint === fingerprint ||
      (!tenantId && row.requestFingerprint === legacyFingerprint && row.reservedVnd === input.expectedTotalVnd))
  await assertP45ProductionDatabase(input.apiDailyLimitVnd !== undefined)
  if (tenantId) {
    const db = mongoose.connection.db
    if (!db) throw new Error("Không thể kiểm tra tenant index")
    for (const [collection, fields] of [
      ["smm_tenant_spend_windows", ["tenantId", "dayStart"]],
      ["smm_tenant_checkouts", ["tenantId", "requestId"]],
    ] as const) {
      const indexes = await db.collection(collection).listIndexes().toArray()
      if (!indexes.some(row => row.unique === true && !row.partialFilterExpression &&
          Object.keys(row.key).join(",") === fields.join(","))) throw new Error(`Thiếu unique index ${collection}`)
    }
  }
  const existing = await SmmOrder.findOne({ userId, clientIdempotencyKey: input.clientIdempotencyKey }).lean()
  if (existing) {
    if (!matchingRequest(existing)) throw new Error("Khóa đặt đơn đã được dùng cho yêu cầu khác")
    return { ...publicOrder(existing), idempotent: true }
  }
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(async () => {
      const previous = await SmmOrder.findOne({ userId, clientIdempotencyKey: input.clientIdempotencyKey }).session(session).lean()
      if (previous) {
        if (!matchingRequest(previous)) throw new Error("Khóa đặt đơn đã được dùng cho yêu cầu khác")
        return { ...publicOrder(previous), idempotent: true }
      }
      const service = await SmmService.findOne({ _id: serviceId, visible: true, available: true }).session(session).lean()
      if (!service || service.type !== "Default" || !Number.isSafeInteger(input.quantity) ||
          input.quantity < service.min || input.quantity > service.max) {
        throw new Error("Dịch vụ NCC chưa hỗ trợ đặt đơn Default hoặc số lượng không hợp lệ")
      }
      const provider = await SmmProvider.findOne({ _id: service.providerId, enabled: true }).session(session).lean()
      if (!provider) throw new Error("Nhà cung cấp chưa hoạt động")
      const tierRow = await SmmCustomerTier.findOne({ userId }).session(session).select("tier").lean()
      const tier: Tier = tierRow?.tier ?? "STANDARD"
      const markupBps = effectiveMarkupBps(provider.markupBps, tier, provider)
      const amount = assertLiveOrderAmount(calculateSmmQuote({
        sourceRatePerThousand: service.ratePerThousand, fxVndPerCurrency: provider.fxVndPerCurrency,
        quantity: input.quantity, markupBps,
      }))
      if (amount !== input.expectedTotalVnd) throw new Error("Giá vừa thay đổi; vui lòng lấy báo giá mới")
      if (input.apiDailyLimitVnd !== undefined) {
        // An atomic document increment inside the wallet transaction prevents two
        // concurrent keys/orders from spending the same remaining daily budget.
        // A unique user/day index is REQUIRED (checked before transactions).
        if (amount > input.apiDailyLimitVnd) {
          throw new Error("Đã vượt hạn mức chi tiêu API trong ngày")
        }
        const dayStart = smmV2UtcDayStart(new Date())
        try {
          const slot = await SmmApiSpendWindow.findOneAndUpdate({
            userId, dayStart, spentVnd: { $lte: input.apiDailyLimitVnd - amount },
          }, { $inc: { spentVnd: amount, orderCount: 1 } },
          { upsert: true, new: true, session, setDefaultsOnInsert: false })
          if (!slot || !Number.isSafeInteger(slot.spentVnd) || slot.spentVnd > input.apiDailyLimitVnd) {
            throw new Error("Đã vượt hạn mức chi tiêu API trong ngày")
          }
        } catch (error) {
          // Unique-key conflict means an existing UTC-day budget document did
          // not match the remaining-budget predicate. A transaction rollback
          // prevents any wallet/outbox mutation on this failure.
          if (error !== null && typeof error === "object" && "code" in error && error.code === 11000) {
            throw new Error("Đã vượt hạn mức chi tiêu API trong ngày")
          }
          throw error
        }
      }
      if (tenantId) {
        // Write-fence the ACTIVE tenant in the SAME wallet transaction. A
        // concurrent admin suspension writes this document and makes one
        // transaction conflict/abort rather than silently charging a suspended
        // tenant after the initial HTTP authentication check.
        const active = await SmmTenant.updateOne({ _id: tenantId, ownerId: userId,
          state: "ACTIVE" }, { $inc: { checkoutMutationSeq: 1 } }, { session })
        if (active.matchedCount !== 1 || active.modifiedCount !== 1) {
          throw new Error("Tenant không còn ACTIVE tại thời điểm đặt đơn")
        }
        // Fence the authenticated key as well as the tenant. A key rotation,
        // expiry or revoke that races this transaction cannot authorize a
        // fresh wallet reservation with the old credential.
        const validKey = await SmmTenantApiKey.updateOne({ _id: tenantApiKeyId!,
          tenantId, ownerId: userId, status: "active", expiresAt: { $gt: new Date() } },
        { $inc: { checkoutMutationSeq: 1 } }, { session })
        if (validKey.matchedCount !== 1 || validKey.modifiedCount !== 1) {
          throw new Error("Khóa tenant đã bị thu hồi hoặc hết hạn")
        }
        const spendLimit = input.tenantDailyLimitVnd!
        if (amount > spendLimit) throw new Error("Vượt hạn mức tenant trong ngày")
        const dayStart = smmV2UtcDayStart(new Date())
        try {
          const slot = await SmmTenantSpendWindow.findOneAndUpdate({ tenantId, dayStart,
            spentVnd: { $lte: spendLimit - amount } },
          { $inc: { spentVnd: amount, orderCount: 1 } },
          { upsert: true, new: true, session, setDefaultsOnInsert: false })
          if (!slot || !Number.isSafeInteger(slot.spentVnd) || slot.spentVnd > spendLimit) throw new Error("Vượt hạn mức tenant trong ngày")
        } catch (error) {
          if (error !== null && typeof error === "object" && "code" in error && error.code === 11000) {
            throw new Error("Vượt hạn mức tenant trong ngày")
          }
          throw error
        }
      }
      const orderId = new Types.ObjectId()
      const path = reservationPath(orderId)
      const now = new Date()
      const wallet = await User.findOneAndUpdate({ _id: userId, banned: 0,
        [path]: { $exists: false },
        $expr: { $gte: [{ $subtract: [{ $ifNull: ["$money", 0] }, { $ifNull: ["$reservedMoney", 0] }] }, amount] },
      }, { $inc: { reservedMoney: amount },
        $set: { [path]: { amount, status: "reserved", createdAt: now, updatedAt: now } },
      }, { new: true, session, projection: { money: 1, reservedMoney: 1 } })
      if (!wallet) throw new Error("Số dư khả dụng không đủ hoặc tài khoản bị khóa")
      if (!Number.isSafeInteger(wallet.money) || !Number.isSafeInteger(wallet.reservedMoney) ||
          wallet.money < wallet.reservedMoney || wallet.reservedMoney < 0) {
        throw new Error("Dữ liệu số dư ví không hợp lệ; transaction đã hủy")
      }
      await SmmOrder.create([{
        _id: orderId, userId, ...(tenantId ? { tenantId } : {}), providerId: provider._id, serviceId, targetLink,
        quantity: input.quantity, clientIdempotencyKey: input.clientIdempotencyKey,
        requestFingerprint: fingerprint, qaSandbox: false, status: "RESERVED",
        reservedVnd: amount, chargedVnd: 0, refundedVnd: 0,
        pricingSnapshot: { tier, markupBps, fxVndPerCurrency: provider.fxVndPerCurrency,
          ratePerThousand: service.ratePerThousand },
      }], { session })
      await SmmWalletOperation.create([{
        businessKey: `smm:${orderId}:RESERVE`, orderId, userId,
        kind: "RESERVE", amountVnd: amount, status: "APPLIED",
      }], { session })
      await SmmLiveDispatch.create([{
        orderId, userId, providerId: provider._id, externalServiceId: service.externalId, state: "PENDING",
      }], { session })
      if (tenantId) {
        await SmmTenantCheckout.create([{ tenantId, ownerId: userId, requestId: input.tenantRequestId!,
          clientRef: input.tenantClientRef!, orderId }], { session })
      }
      return { orderId: String(orderId), status: "RESERVED", reservedVnd: amount,
        chargedVnd: 0, upstreamOrderId: null, idempotent: false }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (!result) throw new Error("Không rõ kết quả giữ tiền; vui lòng tra lại đơn theo khóa cũ")
    return result
  } catch (err) {
    // Unique-key races: return the original only when the request has the same fingerprint.
    const row = await SmmOrder.findOne({ userId, clientIdempotencyKey: input.clientIdempotencyKey }).lean()
    if (row) {
      if (!matchingRequest(row)) throw new Error("Khóa đặt đơn đã được dùng cho yêu cầu khác")
      return { ...publicOrder(row), idempotent: true }
    }
    throw err
  } finally { await session.endSession() }
}

/** Durable accepted supplier ID can be safely settled again without resending the provider request. */
async function settleAcceptedLiveDispatch(dispatchId: Types.ObjectId) {
  const session = await mongoose.startSession()
  try {
    return await session.withTransaction(async () => {
      const dispatch = await SmmLiveDispatch.findOne({ _id: dispatchId, state: "UPSTREAM_ACCEPTED" }).session(session)
      if (!dispatch || !dispatch.upstreamOrderId) return { settled: false }
      const order = await SmmOrder.findOne({ _id: dispatch.orderId, qaSandbox: false, status: "SUBMITTING" }).session(session)
      if (!order || String(order.userId) !== String(dispatch.userId) ||
          String(order.providerId) !== String(dispatch.providerId) ||
          (order.upstreamOrderId && order.upstreamOrderId !== dispatch.upstreamOrderId)) {
        throw new Error("Chứng cứ NCC/đơn không nhất quán")
      }
      const amount = assertLiveOrderAmount(order.reservedVnd)
      const path = reservationPath(dispatch.orderId)
      // Ledger intent MUST predate supplier acceptance. Missing/duplicated rows halt settlement.
      const rows = await SmmWalletOperation.find({ orderId: dispatch.orderId }).session(session).lean()
      if (rows.length !== 1 || rows[0].kind !== "RESERVE" || rows[0].status !== "APPLIED" ||
          rows[0].amountVnd !== amount || String(rows[0].userId) !== String(order.userId)) {
        throw new Error("Sổ tiền RESERVE không nhất quán, cần kiểm tra thủ công")
      }
      const wallet = await User.findOneAndUpdate({ _id: order.userId,
        [`${path}.status`]: "reserved", [`${path}.amount`]: amount,
        reservedMoney: { $gte: amount }, money: { $gte: amount },
      }, { $inc: { money: -amount, reservedMoney: -amount },
        $set: { [`${path}.status`]: "consumed", [`${path}.updatedAt`]: new Date() },
      }, { new: true, session, projection: { money: 1, reservedMoney: 1 } })
      if (!wallet || !Number.isSafeInteger(wallet.money) || !Number.isSafeInteger(wallet.reservedMoney) ||
          wallet.money < 0 || wallet.reservedMoney < 0 || wallet.money < wallet.reservedMoney) {
        throw new Error("Số dư ví không hợp lệ; không tự quyết toán")
      }
      await LogBalance.create([{
        userId: order.userId, moneyBefore: wallet.money + amount,
        moneyAfter: wallet.money, moneyChange: -amount, content: `SMM LIVE CAPTURE ${order._id}`,
      }], { session })
      await SmmWalletOperation.create([{
        businessKey: `smm:${order._id}:CAPTURE`, orderId: order._id, userId: order.userId,
        kind: "CAPTURE", amountVnd: amount, status: "APPLIED",
      }], { session })
      order.upstreamOrderId = dispatch.upstreamOrderId
      order.chargedVnd = amount
      order.status = "PROCESSING"
      await order.save({ session })
      dispatch.state = "SETTLED"
      dispatch.settledAt = new Date()
      await dispatch.save({ session })
      return { settled: true, orderId: String(order._id) }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
  } finally { await session.endSession() }
}

/**
 * Atomically claim the supplier outbox AND transition its order to SUBMITTING.
 * P45.7 used two unrelated writes: a crash between CLAIMED and SUBMITTING
 * stranded a real customer reservation without the required reviewable state.
 * No supplier HTTP is allowed until the transaction has committed.
 *
 * Exported for the disposable, loopback-only MongoDB wallet CI. There is no
 * public route for this helper; an external worker still requires its token.
 */
export async function claimOneLiveSmmDispatch() {
  await assertP45ProductionDatabase()
  const session = await mongoose.startSession()
  try {
    const claimToken = randomUUID()
    const claimed = await session.withTransaction(async () => {
      const dispatch = await SmmLiveDispatch.findOneAndUpdate({ state: "PENDING",
        $or: [{ notBefore: { $lte: new Date() } }, { notBefore: null }, { notBefore: { $exists: false } }],
      }, {
        $set: { state: "CLAIMED", claimToken, claimedAt: new Date() },
      }, { new: true, sort: { notBefore: 1, createdAt: 1 }, session })
      if (!dispatch) return null
      // Read-only financial and ownership preflight BEFORE we change the order.
      // Invalid outboxes must not monopolize the FIFO queue indefinitely.
      const eligible = await SmmOrder.findOne({ _id: dispatch.orderId, qaSandbox: false,
        status: "RESERVED", userId: dispatch.userId, providerId: dispatch.providerId },
      ).session(session).lean()
      const journal = eligible
        ? await SmmWalletOperation.find({ orderId: eligible._id }).session(session).limit(3).lean()
        : []
      const wallet = eligible ? await User.findOne({ _id: eligible.userId,
        [`${reservationPath(eligible._id)}.status`]: "reserved",
        [`${reservationPath(eligible._id)}.amount`]: eligible.reservedVnd,
        reservedMoney: { $gte: eligible.reservedVnd },
        money: { $gte: eligible.reservedVnd },
      }).session(session).select("money reservedMoney").lean() : null
      const invalidLedger = eligible && (!Number.isSafeInteger(eligible.reservedVnd) ||
        eligible.reservedVnd <= 0 || journal.length !== 1 ||
        journal[0].businessKey !== `smm:${eligible._id}:RESERVE` ||
        journal[0].kind !== "RESERVE" || journal[0].status !== "APPLIED" ||
        journal[0].amountVnd !== eligible.reservedVnd ||
        String(journal[0].userId) !== String(eligible.userId) ||
        !wallet || !Number.isSafeInteger(wallet.money) ||
        !Number.isSafeInteger(wallet.reservedMoney) ||
        wallet.money < wallet.reservedMoney || wallet.reservedMoney < 0)
      if (!eligible || invalidLedger) {
        // Quarantine only this invalid intent. The wallet and order are UNTOUCHED
        // and no supplier request can be sent. Admins see it in liveExceptions.
        // Never silently retry or release a reservation with broken evidence.
        dispatch.state = "QUARANTINED"
        dispatch.quarantineReason = !eligible ? "INVALID_ORDER" : "INVALID_WALLET_LEDGER"
        dispatch.claimToken = null
        dispatch.claimedAt = null
        await dispatch.save({ session })
        return { dispatch, order: null, claimToken: null }
      }
      const order = await SmmOrder.findOneAndUpdate({ _id: eligible._id, qaSandbox: false,
        status: "RESERVED", userId: dispatch.userId, providerId: dispatch.providerId },
      { $set: { status: "SUBMITTING" } }, { new: true, session })
      if (!order) throw new Error("Đơn RESERVED vừa thay đổi; rollback claim, không gửi NCC")
      return { dispatch, order, claimToken }

    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (claimed === undefined) throw new Error("Không xác định kết quả claim NCC")
    return claimed
  } finally { await session.endSession() }
}

/**
 * P45.9: supplier response is persisted as an ATOMIC pair of outbox + order
 * transitions. The external request has ALREADY finished and is NEVER retried.
 * A concurrent two-admin decision cannot be overwritten by a late response.
 * Do not call supplier HTTP inside this transaction.
 */
export async function persistLiveSmmSupplierOutcome(input: {
  dispatchId: Types.ObjectId; orderId: Types.ObjectId; claimToken: string
  result: LiveDispatchDecision
}) {
  const session = await mongoose.startSession()
  try {
    return await session.withTransaction(async () => {
      const dispatch = await SmmLiveDispatch.findOne({
        _id: input.dispatchId, orderId: input.orderId,
        state: "CLAIMED", claimToken: input.claimToken,
      }).session(session)
      if (!dispatch) {
        throw new Error("Phiếu NCC đã được đối soát hoặc thay đổi; không ghi đè")
      }
      const order = await SmmOrder.findOne({
        _id: input.orderId, qaSandbox: false, status: "SUBMITTING",
        userId: dispatch.userId, providerId: dispatch.providerId,
        upstreamOrderId: { $exists: false },
      }).session(session)
      if (!order) {
        throw new Error("Đơn NCC đã thay đổi; không ghi đè sau khi admin đối soát")
      }
      if (input.result.outcome === "UNKNOWN") {
        dispatch.state = "UNKNOWN"
        dispatch.unknownReason = input.result.reason
        order.status = "UNKNOWN_UPSTREAM"
        order.pollPausedForReview = true
      } else {
        // The unique providerId/upstreamOrderId index rejects a supplier ID
        // already associated with another order, without partially committing.
        dispatch.state = "UPSTREAM_ACCEPTED"
        dispatch.upstreamOrderId = input.result.orderId
        order.upstreamOrderId = input.result.orderId
      }
      await order.save({ session })
      await dispatch.save({ session })
      return { type: input.result.outcome === "UNKNOWN" ? "unknown" as const : "accepted" as const,
        orderId: String(order._id) }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
  } finally { await session.endSession() }
}

/** Worker processes ONE existing outbox item per invocation. No automatic replay of CLAIMED/UNKNOWN. */
export async function runOneLiveSmmDispatch() {
  await assertP45ProductionDatabase()
  const pendingSettlement = await SmmLiveDispatch.findOne({ state: "UPSTREAM_ACCEPTED" }).sort({ createdAt: 1 }).lean()
  if (pendingSettlement) return { type: "settlement", ...await settleAcceptedLiveDispatch(pendingSettlement._id) }
  const claimed = await claimOneLiveSmmDispatch()
  if (!claimed) return { type: "idle" }
  if (!claimed.order || !claimed.claimToken) {
    // Invalid order/ledger quarantined transactionally; do not starve all other
    // customers' PENDING orders or attempt a supplier HTTP request.
    return { type: "quarantined", orderId: String(claimed.dispatch.orderId) }
  }
  // Both writes have committed before this line, preventing CLAIMED/RESERVED splits.
  const { dispatch, order, claimToken } = claimed
  // A crash at any point after CLAIMED must NEVER cause a second add request.
  const service = await SmmService.findById(order.serviceId).lean()
  const provider = await SmmProvider.findOne({ _id: order.providerId, enabled: true }).select("+encryptedApiKey")
  if (!service || !provider || String(service.providerId) !== String(provider._id) ||
      service.externalId !== dispatch.externalServiceId || service.type !== "Default" ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(dispatch.externalServiceId)) {
    throw new Error("Dữ liệu dịch vụ/NCC thay đổi sau khi giữ tiền; không gửi NCC")
  }
  const journal = await SmmWalletOperation.find({ orderId: order._id }).lean()
  const wallet = await User.findOne({ _id: order.userId,
    [`${reservationPath(order._id)}.status`]: "reserved",
    [`${reservationPath(order._id)}.amount`]: order.reservedVnd,
    reservedMoney: { $gte: order.reservedVnd },
  }).select("_id").lean()
  if (!wallet || journal.length !== 1 || journal[0].kind !== "RESERVE" ||
      journal[0].status !== "APPLIED" || journal[0].amountVnd !== order.reservedVnd ||
      String(journal[0].userId) !== String(order.userId)) {
    throw new Error("Thiếu bằng chứng giữ tiền hợp lệ; không gửi NCC")
  }
  let result: ReturnType<typeof classifyLiveAddReply>
  try {
    const raw = await sendLiveProviderWrite(provider, { action: "add", service: dispatch.externalServiceId,
      link: order.targetLink, quantity: order.quantity })
    result = classifyLiveAddReply(raw)
  } catch {
    // Includes timeouts, invalid JSON and connection errors; NEVER log secrets/body and NEVER retry.
    result = classifyLiveTransportError()
  }
  const recorded = await persistLiveSmmSupplierOutcome({
    dispatchId: dispatch._id, orderId: order._id, claimToken, result,
  })
  if (!recorded) throw new Error("Chưa rõ kết quả lưu phản hồi NCC; cần đối soát")
  if (recorded.type === "unknown") return recorded
  return { type: "accepted", ...await settleAcceptedLiveDispatch(dispatch._id) }
}

export async function listMyLiveSmmOrders(userIdRaw: string) {
  assertP45ProductionConfigured()
  await connectDB()
  const rows = await SmmOrder.find({ userId: oid(userIdRaw), qaSandbox: false }).sort({ createdAt: -1 }).limit(30).lean()
  return rows.map(publicOrder)
}

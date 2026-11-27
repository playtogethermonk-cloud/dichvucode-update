import { createHash } from "node:crypto"
import mongoose, { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { makeSmmBatchPlan, sumPlannedVnd } from "@/lib/smm/batch-plan"
import { calculateSmmQuote } from "@/lib/smm/core"
import { effectiveMarkupBps, type SmmCustomerTier as Tier } from "@/lib/smm/pricing"
import { assertLiveOrderAmount, assertLiveOrderKey } from "@/lib/smm/live-dispatch"
import { assertP45ProductionDatabase } from "./live-checkout.service"
import { SmmLiveBatch } from "@/models/smm-live-batch.model"
import { SmmService } from "@/models/smm-service.model"
import { SmmProvider } from "@/models/smm-provider.model"
import { SmmCustomerTier } from "@/models/smm-customer-tier.model"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmLiveDispatch } from "@/models/smm-live-dispatch.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { User } from "@/models/user.model"

export interface LiveSmmBatchInput {
  userId: string; serviceId: string; links: string[]; quantityPerLink: number
  runs: number; intervalMinutes: number; startAt: string
  expectedTotalVnd: number; clientBatchKey: string
}

/** A01/A02/A03: upfront charge authorization for every child, all in one
 * majority-committed Mongo transaction. Individual supplier sends occur only
 * when the authenticated live worker claims a due outbox row. */
export async function reserveLiveSmmBatch(input: LiveSmmBatchInput) {
  assertLiveOrderKey(input.clientBatchKey)
  assertLiveOrderAmount(input.expectedTotalVnd)
  if (!/^[a-f\d]{24}$/i.test(input.userId) || !/^[a-f\d]{24}$/i.test(input.serviceId)) throw new Error("ID không hợp lệ")
  const userId = new Types.ObjectId(input.userId)
  const serviceId = new Types.ObjectId(input.serviceId)
  // Pure input validation before a DB write; also normalizes links for the hash.
  const inputPlan = makeSmmBatchPlan({ ...input, minQuantity: 1, maxQuantity: 1_000_000_000 })
  const fingerprint = createHash("sha256").update(JSON.stringify([
    input.userId.toLowerCase(), input.serviceId.toLowerCase(), inputPlan,
    input.expectedTotalVnd,
  ])).digest("hex")
  await assertP45ProductionDatabase()
  await connectDB()
  const indexes = await SmmLiveBatch.collection.listIndexes().toArray()
  if (!indexes.some(row => row.unique === true &&
      Object.keys(row.key).join(",") === "userId,clientBatchKey")) {
    throw new Error("Thiếu unique index batch. Chạy migration P46 sau backup")
  }
  const reveal = (row: { _id: unknown; lineCount: number; totalReservedVnd: number; orderIds: unknown[]; status: "RESERVED" | "CANCELED" }) => ({
    batchId: String(row._id), lineCount: row.lineCount, reservedVnd: row.totalReservedVnd,
    orderIds: row.orderIds.map(String), status: row.status,
  })
  const first = await SmmLiveBatch.findOne({ userId, clientBatchKey: input.clientBatchKey }).lean()
  if (first) {
    if (first.fingerprint !== fingerprint) throw new Error("Khóa batch đã dùng với dữ liệu khác")
    return { ...reveal(first), idempotent: true }
  }
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(async () => {
      const previous = await SmmLiveBatch.findOne({ userId, clientBatchKey: input.clientBatchKey }).session(session).lean()
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new Error("Khóa batch đã dùng với dữ liệu khác")
        return { ...reveal(previous), idempotent: true }
      }
      const service = await SmmService.findOne({ _id: serviceId, available: true, visible: true, type: "Default" }).session(session).lean()
      if (!service) throw new Error("Dịch vụ không hỗ trợ live batch")
      const provider = await SmmProvider.findOne({ _id: service.providerId, enabled: true }).session(session).lean()
      if (!provider) throw new Error("Nhà cung cấp ngừng hoạt động")
      const tierRow = await SmmCustomerTier.findOne({ userId }).select("tier").session(session).lean()
      const tier: Tier = tierRow?.tier ?? "STANDARD"
      const markupBps = effectiveMarkupBps(provider.markupBps, tier, provider)
      const plan = makeSmmBatchPlan({ ...input, minQuantity: service.min, maxQuantity: service.max })
      const priced = sumPlannedVnd(plan, quantity => assertLiveOrderAmount(calculateSmmQuote({
        sourceRatePerThousand: service.ratePerThousand, fxVndPerCurrency: provider.fxVndPerCurrency,
        quantity, markupBps,
      })))
      if (priced.totalVnd !== input.expectedTotalVnd) throw new Error("Giá batch thay đổi, hãy báo giá lại")
      const amount = assertLiveOrderAmount(priced.totalVnd)
      // Transaction acquires ONE wallet-write lock for all children. Any
      // failure rolls back the batch, every RESERVE and every outbox row.
      const orderIds = priced.lines.map(() => new Types.ObjectId())
      const now = new Date()
      const reservations: Record<string, { amount: number; status: "reserved"; createdAt: Date; updatedAt: Date }> = {}
      priced.lines.forEach((line, i) => {
        reservations[`balanceReservations.${orderIds[i]}`] = { amount: line.priceVnd, status: "reserved", createdAt: now, updatedAt: now }
      })
      const wallet = await User.findOneAndUpdate({ _id: userId, banned: 0,
        $expr: { $gte: [{ $subtract: [{ $ifNull: ["$money", 0] }, { $ifNull: ["$reservedMoney", 0] }] }, amount] },
      }, { $inc: { reservedMoney: amount }, $set: reservations },
      { new: true, projection: { money: 1, reservedMoney: 1 }, session })
      if (!wallet || !Number.isSafeInteger(wallet.money) || !Number.isSafeInteger(wallet.reservedMoney) ||
          wallet.money < wallet.reservedMoney || wallet.reservedMoney < 0) {
        throw new Error("Ví không đủ số dư khả dụng hoặc dữ liệu tiền không hợp lệ")
      }
      await SmmOrder.create(priced.lines.map((line, i) => ({
        _id: orderIds[i], userId, providerId: provider._id, serviceId,
        targetLink: line.link, quantity: line.quantity,
        clientIdempotencyKey: `b${createHash("sha256").update(`${input.clientBatchKey}:${i}`).digest("hex")}`,
        qaSandbox: false, status: "RESERVED", reservedVnd: line.priceVnd, chargedVnd: 0, refundedVnd: 0,
        pricingSnapshot: { tier, markupBps, fxVndPerCurrency: provider.fxVndPerCurrency,
          ratePerThousand: service.ratePerThousand },
      })), { session, ordered: true })
      await SmmWalletOperation.create(priced.lines.map((line, i) => ({
        businessKey: `smm:${orderIds[i]}:RESERVE`, orderId: orderIds[i], userId,
        kind: "RESERVE", amountVnd: line.priceVnd, status: "APPLIED",
      })), { session, ordered: true })
      await SmmLiveDispatch.create(priced.lines.map((line, i) => ({
        orderId: orderIds[i], userId, providerId: provider._id,
        externalServiceId: service.externalId, state: "PENDING", notBefore: new Date(line.dueAt),
      })), { session, ordered: true })
      const [batch] = await SmmLiveBatch.create([{ userId, serviceId,
        clientBatchKey: input.clientBatchKey, fingerprint, orderIds,
        lineCount: priced.lines.length, totalReservedVnd: amount }], { session })
      return { ...reveal(batch), idempotent: false }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (!result) throw new Error("Không xác định kết quả batch; tra lại theo khóa cũ")
    return result
  } catch (error) {
    const existing = await SmmLiveBatch.findOne({ userId, clientBatchKey: input.clientBatchKey }).lean()
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw new Error("Khóa batch đã dùng với dữ liệu khác")
      return { ...reveal(existing), idempotent: true }
    }
    throw error
  } finally { await session.endSession() }
}

export async function listMyLiveSmmBatches(userId: string) {
  await connectDB()
  return (await SmmLiveBatch.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(30).lean())
    .map(row => ({ ...{ batchId: String(row._id), clientBatchKey: row.clientBatchKey, lineCount: row.lineCount,
      reservedVnd: row.totalReservedVnd, status: row.status, createdAt: row.createdAt }, orderIds: row.orderIds.map(String) }))
}

/** Cancel only an entirely unsent batch. One transaction atomically releases
 * every reservation and prevents worker claim; never cancel a partly sent batch. */
export async function cancelUnsentLiveSmmBatch(userIdRaw: string, batchIdRaw: string) {
  if (!/^[a-f\d]{24}$/i.test(userIdRaw) || !/^[a-f\d]{24}$/i.test(batchIdRaw)) throw new Error("ID không hợp lệ")
  await assertP45ProductionDatabase()
  const userId = new Types.ObjectId(userIdRaw)
  const batchId = new Types.ObjectId(batchIdRaw)
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(async () => {
      const batch = await SmmLiveBatch.findOne({ _id: batchId, userId }).session(session)
      if (!batch) throw new Error("Không tìm thấy batch")
      if (batch.status === "CANCELED") return { canceled: true, idempotent: true }
      const ids = batch.orderIds
      if (ids.length !== batch.lineCount || ids.length < 1 || ids.length > 200) throw new Error("Dữ liệu batch không nhất quán")
      // Mongo transactions prohibit parallel operations on the same session.
      const orders = await SmmOrder.find({ _id: { $in: ids }, userId, qaSandbox: false }).session(session).lean()
      const dispatches = await SmmLiveDispatch.find({ orderId: { $in: ids }, userId }).session(session).lean()
      const journal = await SmmWalletOperation.find({ orderId: { $in: ids }, userId }).session(session).lean()
      const wallet = await User.findOne({ _id: userId, banned: 0 })
        .select("money reservedMoney balanceReservations").session(session).lean()
      if (orders.length !== ids.length || dispatches.length !== ids.length || journal.length !== ids.length || !wallet ||
          !Number.isSafeInteger(wallet.money) || !Number.isSafeInteger(wallet.reservedMoney) || wallet.money < wallet.reservedMoney) {
        throw new Error("Có đơn đang gửi hoặc ví không nhất quán; không thể hủy")
      }
      const orderIndex = new Map(orders.map(o => [String(o._id), o]))
      const dispatchIndex = new Map(dispatches.map(d => [String(d.orderId), d]))
      const journalIndex = new Map(journal.map(j => [String(j.orderId), j]))
      let total = 0n
      const released: Record<string, "released"> = {}
      const guards: Record<string, unknown>[] = []
      for (const id of ids) {
        const key = String(id)
        const order = orderIndex.get(key)
        const dispatch = dispatchIndex.get(key)
        const row = journalIndex.get(key)
        const reservation = wallet.balanceReservations?.[key]
        if (!order || !dispatch || !row || !reservation ||
            order.status !== "RESERVED" || order.chargedVnd !== 0 || order.refundedVnd !== 0 ||
            dispatch.state !== "PENDING" || String(order.providerId) !== String(dispatch.providerId) ||
            row.kind !== "RESERVE" || row.status !== "APPLIED" ||
            row.businessKey !== `smm:${key}:RESERVE` || row.amountVnd !== order.reservedVnd ||
            !Number.isSafeInteger(order.reservedVnd) || order.reservedVnd < 1 ||
            reservation.status !== "reserved" || reservation.amount !== order.reservedVnd) {
          throw new Error("Batch đã bắt đầu gửi hoặc ledger không khớp; không hủy tự động")
        }
        total += BigInt(order.reservedVnd)
        released[`balanceReservations.${key}.status`] = "released"
        guards.push({ [`balanceReservations.${key}.status`]: "reserved",
          [`balanceReservations.${key}.amount`]: order.reservedVnd })
      }
      if (total !== BigInt(batch.totalReservedVnd) || total > BigInt(Number.MAX_SAFE_INTEGER) ||
          wallet.reservedMoney < Number(total)) throw new Error("Tổng tiền batch không khớp")
      const changed = await SmmLiveDispatch.updateMany({ _id: { $in: dispatches.map(d => d._id) },
        userId, state: "PENDING" }, { $set: { state: "CANCELED_UNSENT" } }, { session })
      if (changed.modifiedCount !== ids.length) throw new Error("Worker vừa nhận đơn; transaction hủy rollback")
      const changedOrders = await SmmOrder.updateMany({ _id: { $in: ids }, userId, qaSandbox: false,
        status: "RESERVED" }, { $set: { status: "REJECTED" } }, { session })
      if (changedOrders.modifiedCount !== ids.length) throw new Error("Đơn vừa thay đổi; transaction rollback")
      const updated = await User.findOneAndUpdate({ _id: userId, banned: 0,
        reservedMoney: { $gte: Number(total) }, $and: guards },
      { $inc: { reservedMoney: -Number(total) }, $set: released },
      { new: true, session, projection: { money: 1, reservedMoney: 1 } })
      if (!updated || !Number.isSafeInteger(updated.money) || !Number.isSafeInteger(updated.reservedMoney) ||
          updated.reservedMoney < 0 || updated.money < updated.reservedMoney) throw new Error("Hủy giữ tiền thất bại")
      await SmmWalletOperation.create(ids.map(id => ({ businessKey: `smm:${id}:RELEASE`,
        orderId: id, userId, kind: "RELEASE", amountVnd: orderIndex.get(String(id))!.reservedVnd,
        status: "APPLIED" })), { session, ordered: true })
      batch.status = "CANCELED"
      await batch.save({ session })
      return { canceled: true, idempotent: false, releasedVnd: Number(total) }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
    if (!result) throw new Error("Kết quả hủy không rõ, tra lại batch")
    return result
  } finally { await session.endSession() }
}

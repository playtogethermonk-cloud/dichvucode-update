import type { ClientSession, Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { MarketOrder, MarketStore } from "@/features/marketplace/models"
import { MarketSellerBalance, MarketSettlement, MarketJournal } from "@/features/marketplace/finance-models"
import { MarketPostSettlementClaim, type IMarketPostSettlementClaim } from "@/features/marketplace/recovery-models"
import { planPostSettlementRecovery, planRecoveryCollection } from "@/features/marketplace/post-settlement-policy.mjs"
import { User } from "@/models/user.model"
import { invalidateCurrentUser } from "@/services/auth.service"
import { createForUser } from "@/services/notification.service"
import { emitToUser } from "@/lib/realtime/emit"
import { withMarketTransaction } from "@/features/marketplace/transaction"

const sid = (value: unknown) => String(value)

/** No Buyer wallet credit until all Seller funds for the claim have been collected.
 * Called inside the SAME transaction which locks Seller funds. Platform absorbs its
 * original proportional commission, including any already-awarded affiliate cost.
 */
async function completeRecoveryClaim(claim: IMarketPostSettlementClaim, session: ClientSession) {
  if (claim.collectedSeller !== claim.sellerShare || claim.status !== "PENDING_RECOVERY")
    throw new Error("RECOVERY_NOT_FULLY_FUNDED")
  const changed = await MarketOrder.updateOne({ _id: claim.orderId, status: "COMPLETED", paymentStatus: "CHARGED",
    refundedAmount: { $in: [0, null] } }, { $set: { refundedAmount: claim.refundAmount } }, { session })
  if (changed.modifiedCount !== 1) throw new TRPCError({ code: "CONFLICT", message: "Đơn đã có hoàn tiền hoặc bị đổi trạng thái; cần Admin đối soát" })
  const buyer = await User.updateOne({ _id: claim.buyerId }, { $inc: { money: claim.refundAmount } }, { session })
  if (buyer.modifiedCount !== 1) throw new Error("RECOVERY_BUYER_MISSING")
  const entries = [{ eventKey: `postrefund:${sid(claim._id)}:seller`, orderId: claim.orderId, storeId: claim.storeId,
    debit: "platform:refund-held", credit: `buyer:${sid(claim.buyerId)}:wallet`, amount: claim.sellerShare,
    note: "Đã thu hồi đầy đủ phần Seller sau quyết toán" }]
  if (claim.platformShare > 0) entries.push({ eventKey: `postrefund:${sid(claim._id)}:platform`, orderId: claim.orderId, storeId: claim.storeId,
    debit: "platform:fee-reversal", credit: `buyer:${sid(claim.buyerId)}:wallet`, amount: claim.platformShare,
    note: "VNHost hoàn lại phần phí của mình; hoa hồng Affiliate cũ không được trừ từ Seller" })
  await MarketJournal.insertMany(entries, { session })
  claim.status = "REFUNDED"
  claim.refundedAt = new Date()
  await claim.save({ session })
}

/** Called during normal Seller settlement; debt is collected before adding
 * *withdrawable* balance. Multiple cases paid oldest-first, idempotent per
 * settlement ID. This function must only run in the settlement transaction.
 */
async function collectFromSellerSource(session: ClientSession, storeId: Types.ObjectId,
    sourceKey: string, journalDebit: string, sourceOrderId: Types.ObjectId | null, amount: number) {
  let remaining = amount
  let recovered = 0
  const buyerIds: string[] = []
  const claims = await MarketPostSettlementClaim.find({ storeId, status: "PENDING_RECOVERY" })
    .sort({ createdAt: 1, _id: 1 }).session(session)
  for (const claim of claims) {
    const plan = planRecoveryCollection(claim.sellerShare, claim.collectedSeller, remaining)
    if (!plan.collect) continue
    claim.collectedSeller += plan.collect
    remaining = plan.availableAfter
    recovered += plan.collect
    await MarketJournal.create([{ eventKey: `recover:${sourceKey}:${sid(claim._id)}`,
      orderId: sourceOrderId || claim.orderId, storeId, debit: journalDebit, credit: "platform:refund-held", amount: plan.collect,
      note: `Bù công nợ Seller cho yêu cầu ${sid(claim._id)} từ ${sourceKey}` }], { session })
    if (plan.complete) {
      await completeRecoveryClaim(claim, session)
      buyerIds.push(sid(claim.buyerId))
    } else await claim.save({ session })
    if (remaining === 0) break
  }
  return { available: remaining, recovered, buyerIds }
}

/** Money coming from a fresh settlement: source is platform escrow. */
export async function recoverFromSellerSettlement(session: ClientSession, storeId: Types.ObjectId,
    settlementOrderId: Types.ObjectId, amount: number) {
  return collectFromSellerSource(session, storeId, `settle:${sid(settlementOrderId)}`,
    "platform:escrow", settlementOrderId, amount)
}

/** When Admin rejects a withdrawal which was requested BEFORE a refund claim,
 * use the held payout first to satisfy Buyer recovery, then return any remainder
 * to Seller's available balance. Never silently release held funds past a debt.
 */
export async function recoverFromRejectedWithdrawal(session: ClientSession, storeId: Types.ObjectId,
    withdrawalId: Types.ObjectId, amount: number) {
  return collectFromSellerSource(session, storeId, `reject:${sid(withdrawalId)}`,
    `seller:${sid(storeId)}:withdrawal-held`, null, amount)
}

/** An Admin-only, one-claim-per-order workflow for already-settled Seller orders.
 * Does NOT automatically transfer bank money and does NOT mint an unfunded refund.
 * The claim stays PENDING_RECOVERY until enough proceeds are reserved.
 */
export async function openPostSettlementRefund(input: {
  orderId: string; refundAmount: number; reason: string; adminId: Types.ObjectId
}) {
  if (input.reason.trim().length < 12) throw new TRPCError({ code: "BAD_REQUEST", message: "Cần lý do ít nhất 12 ký tự" })
  const result = await withMarketTransaction(async session => {
    const order = await MarketOrder.findOne({ _id: input.orderId, status: "COMPLETED", paymentStatus: "CHARGED",
      refundedAmount: { $in: [0, null] } }).session(session)
    if (!order || (order.settlementAmount !== undefined && order.settlementAmount !== order.total))
      throw new TRPCError({ code: "CONFLICT", message: "Chỉ hỗ trợ đơn Seller đã hoàn tất, chưa từng hoàn tiền và không giao dở" })
    const store = await MarketStore.findOne({ _id: order.storeId, ownerType: "SELLER", ownerId: order.sellerId }).session(session)
    if (!store) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chỉ xử lý gian hàng Seller đã xác minh" })
    const settlement = await MarketSettlement.findOne({ orderId: order._id, storeId: store._id }).session(session)
    if (!settlement || settlement.gross !== order.total)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn thiếu quyết toán phù hợp; cần kiểm tra sổ cái" })
    if (await MarketPostSettlementClaim.exists({ orderId: order._id }).session(session))
      throw new TRPCError({ code: "CONFLICT", message: "Đơn đã có yêu cầu thu hồi sau quyết toán" })
    let plan: ReturnType<typeof planPostSettlementRecovery>
    try { plan = planPostSettlementRecovery(settlement.gross, settlement.net, input.refundAmount) }
    catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Tiền hoàn phải là VND nguyên từ 1.000đ, tối đa 5 triệu và không vượt tiền đơn" }) }
    // CAS guard for concurrent Admin requests; unique claim index is a second guard.
    const reservedOrder = await MarketOrder.updateOne({ _id: order._id,
      postSettlementClaimOpenedAt: { $exists: false }, refundedAmount: { $in: [0, null] } },
      { $set: { postSettlementClaimOpenedAt: new Date() } }, { session })
    if (reservedOrder.modifiedCount !== 1)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn đã mở đối soát sau quyết toán" })
    const balance = await MarketSellerBalance.findOne({ storeId: store._id, sellerId: order.sellerId }).session(session)
    if (!balance) throw new TRPCError({ code: "CONFLICT", message: "Thiếu số dư Seller của đơn đã quyết toán" })
    const coll = planRecoveryCollection(plan.sellerShare, 0, balance.available)
    const changed = await MarketSellerBalance.updateOne({ _id: balance._id, available: { $gte: coll.collect } },
      { $inc: { available: -coll.collect, recoveryDebt: coll.remaining } }, { session })
    if (changed.matchedCount !== 1) throw new TRPCError({ code: "CONFLICT", message: "Số dư Seller vừa thay đổi, vui lòng thử lại" })
    const [claim] = await MarketPostSettlementClaim.create([{ orderId: order._id, storeId: store._id,
      sellerId: order.sellerId, buyerId: order.buyerId, approvedBy: input.adminId,
      ...plan, collectedSeller: coll.collect, reason: input.reason.trim(), status: "PENDING_RECOVERY" }], { session })
    if (coll.collect > 0) await MarketJournal.create([{ eventKey: `recover:initial:${sid(claim._id)}`,
      orderId: order._id, storeId: store._id, debit: `seller:${sid(store._id)}:available`,
      credit: "platform:refund-held", amount: coll.collect,
      note: `Admin ${sid(input.adminId)} mở thu hồi sau quyết toán` }], { session })
    if (coll.complete) await completeRecoveryClaim(claim, session)
    return { id: sid(claim._id), refunded: coll.complete, recovered: coll.collect, remaining: coll.remaining,
      refundAmount: plan.refundAmount, buyerId: sid(order.buyerId) }
  })
  if (result.refunded) await notifyRecoveredBuyer(result.buyerId)
  else void createForUser(result.buyerId, { type: "order", title: "Đang đối soát khoản hoàn sau quyết toán",
    content: "Admin đã mở hồ sơ; tiền chỉ về ví khi thu hồi đủ phần Seller.", link: `/customer/orders/${input.orderId}` }).catch(() => {})
  return { id: result.id, refunded: result.refunded, recovered: result.recovered,
    remaining: result.remaining, refundAmount: result.refundAmount }
}

/** Human Admin cancellation of a PENDING claim made in error. Refund any
 * collected Seller amount and clear the remaining debt in one DB transaction.
 * A completed Buyer refund cannot be cancelled/reversed by this action.
 */
export async function cancelPostSettlementRefund(input: {
  claimId: string; reason: string; adminId: Types.ObjectId
}) {
  if (input.reason.trim().length < 12) throw new TRPCError({ code: "BAD_REQUEST", message: "Lý do hủy đối soát phải tối thiểu 12 ký tự" })
  const result = await withMarketTransaction(async session => {
    const claim = await MarketPostSettlementClaim.findOne({ _id: input.claimId, status: "PENDING_RECOVERY" }).session(session)
    if (!claim) throw new TRPCError({ code: "CONFLICT", message: "Không thể hủy hồ sơ đã hoàn tiền hoặc đã hủy" })
    const remaining = claim.sellerShare - claim.collectedSeller
    if (remaining < 0) throw new Error("INVALID_RECOVERY_BALANCE")
    const updated = await MarketSellerBalance.updateOne({ storeId: claim.storeId, sellerId: claim.sellerId,
      recoveryDebt: { $gte: remaining } }, { $inc: { recoveryDebt: -remaining, available: claim.collectedSeller } }, { session })
    if (updated.matchedCount !== 1) throw new TRPCError({ code: "CONFLICT", message: "Công nợ Seller không khớp; cần đối soát thủ công" })
    if (claim.collectedSeller > 0) await MarketJournal.create([{ eventKey: `recover:cancel:${sid(claim._id)}`,
      orderId: claim.orderId, storeId: claim.storeId, debit: "platform:refund-held",
      credit: `seller:${sid(claim.storeId)}:available`, amount: claim.collectedSeller,
      note: `Admin ${sid(input.adminId)} hủy hồ sơ: ${input.reason.trim()}`.slice(0,350) }], { session })
    claim.status = "CANCELLED"
    claim.cancelledAt = new Date()
    claim.cancelledBy = input.adminId
    claim.cancelledReason = input.reason.trim()
    await claim.save({ session })
    return { ok: true, returnedToSeller: claim.collectedSeller, debtCleared: remaining,
      buyerId: sid(claim.buyerId), sellerId: sid(claim.sellerId), orderId: sid(claim.orderId) }
  })
  void createForUser(result.buyerId, { type: "order", title: "Hồ sơ hoàn tiền sau quyết toán đã hủy",
    content: "Admin đã hủy hồ sơ thu hồi đang chờ; xem chi tiết đơn.", link: `/customer/orders/${result.orderId}` }).catch(() => {})
  void createForUser(result.sellerId, { type: "system", title: "Đã hủy hồ sơ thu hồi tiền Seller",
    content: "Số tiền đã thu được hoàn trả về số dư gian hàng.", link: "/seller/finance" }).catch(() => {})
  return { ok: true, returnedToSeller: result.returnedToSeller, debtCleared: result.debtCleared }
}

/** Realtime notifications are best-effort, AFTER transaction commit. */
export async function notifyRecoveredBuyer(buyerId: string) {
  try {
    invalidateCurrentUser(buyerId)
    const buyer = await User.findById(buyerId).select("money reservedMoney").lean()
    if (buyer) emitToUser(buyerId, "balance:update", { money: buyer.money,
      reservedMoney: buyer.reservedMoney, availableMoney: buyer.money - buyer.reservedMoney })
    void createForUser(buyerId, { type: "order", title: "Đã hoàn tiền sau đối soát Marketplace",
      content: "Khoản hoàn đã ghi có vào ví VNHost. Mở chi tiết đơn để kiểm tra.", link: "/customer/orders" }).catch(() => {})
  } catch { /* committed; page refresh will show the correct money */ }
}

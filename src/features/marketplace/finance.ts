import { marketAffiliateAward } from "@/features/marketplace/affiliate-policy.mjs"
import { recoverFromSellerSettlement, recoverFromRejectedWithdrawal, notifyRecoveredBuyer } from "@/features/marketplace/post-settlement-recovery"
import { MarketAffiliateCredit } from "@/features/marketplace/affiliate-models"
import { MarketFeatureSettings } from "@/features/marketplace/extension-models"
import { LogBalance } from "@/models/log.model"
import { planIncompleteDeliveryPayment } from "@/features/marketplace/partial-delivery-policy.mjs"
import { planPartialDisputeRefund } from "@/features/marketplace/partial-policy.mjs"
import { needsSecondWithdrawalApproval } from "@/features/marketplace/extension-policies.mjs"
import { calculateSettlement, canSettleOrder } from "@/features/marketplace/policies.mjs"
import { DEFAULT_ESCROW_HOURS, ESCROW_POLICY_VERSION, escrowDeadline } from "@/features/marketplace/escrow-policy.mjs"
import { Types } from "mongoose"
import { withMarketTransaction } from "@/features/marketplace/transaction"
export { withMarketTransaction } from "@/features/marketplace/transaction"
import { TRPCError } from "@trpc/server"
import { MarketOrder, MarketStore, MarketStock } from "@/features/marketplace/models"
import { MarketSellerBalance, MarketSettlement, MarketJournal, MarketWithdrawal, MarketSettings } from "@/features/marketplace/finance-models"
import { User } from "@/models/user.model"
import { invalidateCurrentUser } from "@/services/auth.service"
import { encryptValue, decryptValue } from "@/lib/encryption"
import { emitToUser } from "@/lib/realtime/emit"
export const marketId = (id: string | Types.ObjectId) => String(id)
export const marketMoney = (amount: number) => Number.isSafeInteger(amount) && amount >= 0
/** Đọc chính sách tài chính chung: phí sàn, thời gian giữ tiền và rút tiền. */
export async function marketSettings() {
  const s = await MarketSettings.findOne({ key: "global" }).lean()
  return {
    commissionBps: s?.commissionBps ?? 500,
    // V4.2 config had 48h. Until the audited settings migration, enforce 168h for new orders.
    reviewHours: s?.escrowPolicyVersion === ESCROW_POLICY_VERSION ? s.reviewHours : DEFAULT_ESCROW_HOURS,
    minWithdrawal: s?.minWithdrawal ?? 50000,
    dualApprovalThreshold: s?.dualApprovalThreshold ?? 10000000, affiliateFeeShareBps: s?.affiliateFeeShareBps ?? 2000
  }
}
/** Exactly one release per order. Both wallet liability and order state move atomically. */
/**
 * Quyết toán đơn đã giao: tính phí nền tảng và chuyển tiền từ escrow.
 * Mỗi đơn chỉ quyết toán một lần; toàn bộ ghi sổ thực hiện trong transaction.
 * Affiliate nhận chia sẻ từ phí sàn, không cộng phí vào khoản Buyer đã trả.
 */
export async function settleMarketOrder(orderId: string) {
  const outcome = await withMarketTransaction(async (session) => {
    const order = await MarketOrder.findById(orderId).session(session)
    if (!order)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (order.status === "COMPLETED")
      return { settled: false, alreadyDone: true }
    const settings = await marketSettings()
    if (!canSettleOrder({
      status: order.status, paymentStatus: order.paymentStatus,
      deliveredAt: order.deliveredAt, reviewDeadlineAt: order.reviewDeadlineAt, now: Date.now()
    })) {
      throw new TRPCError({ code: "CONFLICT", message: "Đơn chưa đủ điều kiện quyết toán hoặc chưa hết thời gian kiểm tra" })
    }
    const store = await MarketStore.findById(order.storeId).session(session)
    if (!store)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không xác định được gian hàng" })
    if (store.slug === "vnhost-official" && store.ownerType !== "SYSTEM")
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gian hàng chính thức chưa được chuyển sang quyền sở hữu hệ thống" })
    const platformOwned = store.ownerType === "SYSTEM" && store.slug === "vnhost-official"
    if (!platformOwned && (!store.ownerId || String(order.sellerId) !== String(store.ownerId) ||
      !(await User.exists({ _id: order.sellerId }).session(session))))
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không xác định được Seller" })
    const billable = order.settlementAmount ?? order.total
    const { fee, net, appliedFeeBps: feeBps } = calculateSettlement(billable, settings.commissionBps, platformOwned)
    if (!marketMoney(net) || !marketMoney(fee) || net <= 0)
      throw new Error("INVALID_SETTLEMENT_AMOUNT")
    const existing = await MarketSettlement.findOne({ orderId: order._id }).session(session)
    if (existing)
      throw new TRPCError({ code: "CONFLICT", message: "Đã có quyết toán, cần kiểm tra sổ cái" })
    // Post-settlement recovery claims, if any, are collected from Seller's new
    // proceeds BEFORE they become withdrawable. No negative balances or bank payout.
    const recovery = platformOwned ? { available: net, recovered: 0, buyerIds: [] as string[] } :
      await recoverFromSellerSettlement(session, store._id, order._id, net)
    if (!platformOwned)
      await MarketSellerBalance.updateOne({ storeId: store._id }, {
        $setOnInsert: { storeId: store._id, sellerId: order.sellerId, withdrawalHeld: 0, totalPaidOut: 0 },
        $inc: { available: recovery.available, recoveryDebt: -recovery.recovered },
      }, { upsert: true, session, setDefaultsOnInsert: false })
    await MarketSettlement.create([{
      orderId: order._id, storeId: store._id, sellerId: order.sellerId,
      gross: billable, fee, net, feeBps, settledAt: new Date()
    }], { session })
    const entries = [{
      eventKey: `settle:${orderId}:${platformOwned ? "platform" : "seller"}`, orderId: order._id, storeId: store._id,
      debit: "platform:escrow", credit: platformOwned ? "platform:revenue" : `seller:${marketId(store._id)}:available`,
      amount: recovery.available, note: platformOwned ? "Doanh thu gian hàng chính thức" : "Số dư Seller sau bù công nợ"
    }].filter(e => e.amount > 0)
    if (fee > 0)
      entries.push({
        eventKey: `settle:${orderId}:fee`, orderId: order._id, storeId: store._id,
        debit: "platform:escrow", credit: "platform:commission", amount: fee, note: "Phí sàn"
      })
    // Affiliate is funded ONLY from the fee already earned by VNHost, never
    // from Seller net or buyer escrow. Credited once, in this SAME settlement.
    const affiliateEnabled = fee > 0 && (await MarketFeatureSettings.findOne({ key: "global" }).session(session))?.marketplaceAffiliate === true
const payout = affiliateEnabled ? marketAffiliateAward(fee, settings.affiliateFeeShareBps, order.referrerId ? String(order.referrerId) : "", String(order.buyerId), String(order.sellerId)) : 0
    let affiliateJournal: {
      eventKey: string
      orderId: typeof order._id
      storeId: typeof store._id
      debit: string
      credit: string
      amount: number
      note: string
    } | undefined
    if (payout > 0 && order.referrerId) {
const credited = await User.findOneAndUpdate({ _id: order.referrerId, banned: { $ne: 1 } }, { $inc: { refMoney: payout, refTotalMoney: payout, refAmount: billable } }, { new: true, session, projection: { refMoney: 1 } })
      if (credited) {
        await MarketAffiliateCredit.create([{
          orderId: order._id, referrerId: order.referrerId,
          buyerId: order.buyerId, sourceFee: fee, commission: payout
        }], { session })
        await LogBalance.create([{
          userId: order.referrerId,
          moneyBefore: credited.refMoney - payout, moneyChange: payout, moneyAfter: credited.refMoney,
          content: `[Hoa hồng Marketplace] ${payout}đ từ phí sàn đơn ${orderId}`
        }], { session })
        affiliateJournal = {
          eventKey: `affiliate:${orderId}`, orderId: order._id, storeId: store._id,
          debit: "platform:commission", credit: `affiliate:${marketId(order.referrerId)}:refMoney`, amount: payout,
          note: "Chia phí sàn sau quyết toán"
        }
      }
    }
    await MarketJournal.insertMany([
      {
        eventKey: `charge:${orderId}`, orderId: order._id, storeId: store._id,
        debit: `buyer:${marketId(order.buyerId)}:wallet`, credit: "platform:escrow", amount: billable,
        note: "Đã thu từ ví người mua"
      },
      ...entries,
      ...(affiliateJournal ? [affiliateJournal] : []),
    ], { session })
    order.status = "COMPLETED"
    await order.save({ session })
    return { settled: true, gross: billable, fee, net, recoveryBuyerIds: recovery.buyerIds }
  })
  // A Buyer refund may have been fully funded by this settlement. Notify only
  // after commit; never emit a wallet update during a retryable transaction.
  if ("recoveryBuyerIds" in outcome && outcome.recoveryBuyerIds) {
    for (const buyerId of outcome.recoveryBuyerIds)
      await notifyRecoveredBuyer(buyerId)
  }
  return outcome
}
/** Refund only unsettled charged orders, in a single DB transaction. Never return delivered stock to inventory. */
/** Hoàn tiền đơn qua sổ cái; không hoàn trực tiếp ngoài transaction. */
export async function refundMarketOrder(orderId: string, reason: string) {
  const result = await withMarketTransaction(async (session) => {
    const order = await MarketOrder.findById(orderId).session(session)
    if (!order || order.status !== "DISPUTED" || order.paymentStatus !== "CHARGED") {
      throw new TRPCError({ code: "CONFLICT", message: "Chỉ hoàn tiền đơn đang tranh chấp, đã trừ ví và chưa quyết toán" })
    }
    if (await MarketSettlement.exists({ orderId: order._id }).session(session))
      throw new TRPCError({ code: "CONFLICT", message: "Tiền đã quyết toán cho Seller" })
    const billable = order.settlementAmount ?? order.total
    const user = await User.updateOne({ _id: order.buyerId }, { $inc: { money: billable } }, { session })
    if (user.matchedCount !== 1)
      throw new Error("BUYER_MISSING")
    await MarketJournal.insertMany([
      {
        eventKey: `charge:${orderId}`, orderId: order._id, storeId: order.storeId,
        debit: `buyer:${marketId(order.buyerId)}:wallet`, credit: "platform:escrow", amount: billable,
        note: "Đã thu từ ví người mua"
      },
      {
        eventKey: `refund:${orderId}`, orderId: order._id,
        storeId: order.storeId, debit: "platform:escrow", credit: `buyer:${marketId(order.buyerId)}:wallet`,
        amount: billable, note: reason.slice(0, 350)
      },
    ], { session })
    order.status = "REFUNDED"
    order.refundedAmount = billable
    order.paymentStatus = "REFUNDED"
    await order.save({ session })
    return { refunded: true, amount: billable, buyerId: order.buyerId }
  })
  // Post-commit notifications must not break an already-finalized refund.
  try {
    invalidateCurrentUser(String(result.buyerId))
    const buyer = await User.findById(result.buyerId).select("money reservedMoney").lean()
    if (buyer)
      emitToUser(result.buyerId, "balance:update", {
        money: buyer.money,
        reservedMoney: buyer.reservedMoney, availableMoney: buyer.money - buyer.reservedMoney
      })
  }
  catch { /* refund is committed; the user can reload balance */ }
  return { refunded: result.refunded, amount: result.amount }
}
/** Admin dispute outcome: refund some of an already-CHARGED, UNSETTLED order.
 * One snapshot transaction writes buyer wallet, seller liability, immutable journal,
 * settlement and terminal order state. No partial refund is ever made after payout.
 * To avoid phantom refunds, the amount must be below the order gross and >= 1,000 VND.
 */
export async function resolvePartialMarketRefund(orderId: string, refund: number, note: string, adminId: string) {
  if (note.trim().length < 12)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Cần ghi lý do tối thiểu 12 ký tự" })
  const result = await withMarketTransaction(async (session) => {
    const order = await MarketOrder.findOne({ _id: orderId, status: "DISPUTED", paymentStatus: "CHARGED" }).session(session)
    if (!order)
      throw new TRPCError({ code: "CONFLICT", message: "Chỉ hoàn một phần cho đơn đã thu tiền và đang tranh chấp" })
    if (await MarketSettlement.exists({ orderId: order._id }).session(session))
      throw new TRPCError({ code: "CONFLICT", message: "Đơn đã quyết toán, cần đối soát riêng" })
    // Partial refund also settles the seller remainder, so it must wait the full escrow period.
    if (!order.reviewDeadlineAt || order.reviewDeadlineAt.getTime() > Date.now())
      throw new TRPCError({ code: "CONFLICT", message: "Chưa hết 7 ngày giữ tiền; có thể hoàn toàn bộ hoặc chờ đến hạn để hoàn một phần" })
    const store = await MarketStore.findById(order.storeId).session(session)
    if (!store)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không xác định gian hàng" })
    const official = store.ownerType === "SYSTEM" && store.slug === "vnhost-official"
    if (store.ownerType === "SYSTEM" && !official)
      throw new TRPCError({ code: "CONFLICT", message: "Gian hàng hệ thống không hợp lệ" })
    if (!official && (!store.ownerId || String(store.ownerId) !== String(order.sellerId)))
      throw new TRPCError({ code: "CONFLICT", message: "Chủ gian hàng không khớp" })
    const settings = await marketSettings()
    let plan: ReturnType<typeof planPartialDisputeRefund>
    try {
      plan = planPartialDisputeRefund(order.settlementAmount ?? order.total, refund, settings.commissionBps, official)
    }
    catch {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Số tiền hoàn một phần không hợp lệ" })
    }
    const updatedBuyer = await User.updateOne({ _id: order.buyerId }, { $inc: { money: plan.refund } }, { session })
    if (updatedBuyer.modifiedCount !== 1)
      throw new Error("PARTIAL_REFUND_BUYER_MISSING")
    if (!official)
      await MarketSellerBalance.updateOne({ storeId: store._id }, {
        $setOnInsert: { storeId: store._id, sellerId: order.sellerId, withdrawalHeld: 0, totalPaidOut: 0 },
        $inc: { available: plan.net },
      }, { upsert: true, session, setDefaultsOnInsert: false })
    await MarketSettlement.create([{
      orderId: order._id, storeId: store._id, sellerId: order.sellerId,
      gross: plan.gross, fee: plan.fee, net: plan.net, feeBps: plan.feeBps, settledAt: new Date()
    }], { session })
    const entries = [
      {
        eventKey: `charge:${orderId}`, orderId: order._id, storeId: store._id,
        debit: `buyer:${marketId(order.buyerId)}:wallet`, credit: "platform:escrow", amount: order.settlementAmount ?? order.total,
        note: "Đã thu tiền mua tài nguyên MMO"
      },
      {
        eventKey: `refund:partial:${orderId}`, orderId: order._id, storeId: store._id,
        debit: "platform:escrow", credit: `buyer:${marketId(order.buyerId)}:wallet`, amount: plan.refund,
        note: `${note.slice(0, 235)}; Admin ${adminId}`
      },
      {
        eventKey: `settle:${orderId}:${official ? "platform" : "seller"}`, orderId: order._id, storeId: store._id,
        debit: "platform:escrow", credit: official ? "platform:revenue" : `seller:${marketId(store._id)}:available`,
        amount: plan.net, note: "Quyết toán số tiền còn lại sau hoàn một phần"
      },
    ]
    if (plan.fee > 0)
      entries.push({
        eventKey: `settle:${orderId}:fee`, orderId: order._id, storeId: store._id,
        debit: "platform:escrow", credit: "platform:commission", amount: plan.fee, note: "Phí sàn sau hoàn tiền"
      })
    await MarketJournal.insertMany(entries, { session })
    order.refundedAmount = plan.refund
    order.status = "COMPLETED" // dispute resolved; original gross remains immutable for reporting
    await order.save({ session })
    return { ...plan, buyerId: order.buyerId }
  })
  try {
    invalidateCurrentUser(String(result.buyerId))
    const buyer = await User.findById(result.buyerId).select("money reservedMoney").lean()
    if (buyer)
      emitToUser(result.buyerId, "balance:update", {
        money: buyer.money, reservedMoney: buyer.reservedMoney,
        availableMoney: buyer.money - buyer.reservedMoney
      })
  }
  catch { /* financial transaction is already durable */ }
  return { ok: true, gross: result.gross, refunded: result.refund, fee: result.fee, sellerNet: result.net }
}
/** Manual partial delivery reached deadline; capture only units actually received,
 * release the remainder of the held wallet amount. No funds move outside transaction.
 * This creates a DELIVERED order for the review period; settlement follows usual path.
 */
export async function resolveIncompleteMarketDelivery(orderId: string, note: string, adminId: string) {
  if (note.trim().length < 12)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Cần lý do đối soát tối thiểu 12 ký tự" })
  const result = await withMarketTransaction(async (session) => {
    const order = await MarketOrder.findOne({
      _id: orderId, deliveryMode: "MANUAL", status: "RECONCILING",
      paymentStatus: "RESERVED", deliveredQuantity: { $gt: 0 }
    }).session(session)
    if (!order)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn không phải giao dở cần đối soát" })
    let plan: ReturnType<typeof planIncompleteDeliveryPayment>
    try {
      plan = planIncompleteDeliveryPayment(order.quantity, order.deliveredQuantity || 0, order.total)
    }
    catch {
      throw new TRPCError({ code: "CONFLICT", message: "Giá trị/số lượng không cho phép quyết toán từng phần" })
    }
    const rows = await MarketStock.find({ orderId: order._id, status: "RESERVED" }).select("+encryptedContent").sort({ _id: 1 }).session(session)
    if (rows.length !== order.deliveredQuantity)
      throw new TRPCError({ code: "CONFLICT", message: "Kho giao từng phần không khớp số lượng; cần đối chiếu thủ công" })
    const content = rows.map((row, i) => {
      const value = decryptValue(row.encryptedContent)
      if (!value)
        throw new Error("PARTIAL_DELIVERY_DECRYPT_ERROR")
      return `${i + 1}. ${value}`
    }).join("\n")
    const path = `balanceReservations.${order.referenceId}`
    const changed = await User.updateOne({
      _id: order.buyerId, reservedMoney: { $gte: order.total }, money: { $gte: plan.charged },
      [`${path}.status`]: "reserved", [`${path}.amount`]: order.total
    }, {
      $inc: { money: -plan.charged, reservedMoney: -order.total },
      $set: { [`${path}.status`]: "consumed", [`${path}.amount`]: plan.charged, [`${path}.updatedAt`]: new Date() }
    }, { session })
    if (changed.modifiedCount !== 1)
      throw new TRPCError({ code: "CONFLICT", message: "Không khớp tiền giữ trong ví; chưa thu tiền" })
    order.status = "DELIVERED"
    order.paymentStatus = "CHARGED"
    order.settlementAmount = plan.charged
    order.releasedAmount = plan.released
    const encryptedDelivery = encryptValue(content)
  if (!encryptedDelivery) throw new Error("Không thể mã hóa dữ liệu giao hàng")
  order.encryptedDelivery = encryptedDelivery
    order.deliveredAt = new Date()
    order.reviewDeadlineAt = escrowDeadline(order.deliveredAt, order.escrowHours ?? DEFAULT_ESCROW_HOURS)
    await order.save({ session })
    await MarketStock.updateMany({ orderId: order._id, status: "RESERVED" }, { $set: { status: "DELIVERED", deliveredAt: order.deliveredAt } }, { session })
    // An explicit journal audit for release. Reserved funds were not a ledger debit:
    // only the captured amount becomes the charge when the order is settled.
    await MarketJournal.create([{
      eventKey: `partial:release:${orderId}`, orderId: order._id, storeId: order.storeId,
      debit: `buyer:${marketId(order.buyerId)}:reserved`, credit: `buyer:${marketId(order.buyerId)}:available`,
      amount: plan.released, note: `${note.slice(0, 235)}; Admin ${adminId}`
    }], { session })
    return { ...plan, buyerId: order.buyerId }
  })
  try {
    invalidateCurrentUser(String(result.buyerId))
    const buyer = await User.findById(result.buyerId).select("money reservedMoney").lean()
    if (buyer)
      emitToUser(result.buyerId, "balance:update", {
        money: buyer.money, reservedMoney: buyer.reservedMoney,
        availableMoney: buyer.money - buyer.reservedMoney
      })
  }
  catch { /* committed; balance refreshes on reload */ }
  return { ok: true, charged: result.charged, released: result.released }
}
/** Seller gửi yêu cầu rút tiền; không thực hiện chuyển khoản ngân hàng. */
export async function requestMarketWithdrawal(input: {
  storeId: Types.ObjectId
  sellerId: Types.ObjectId
  amount: number
  bankName: string
  encryptedAccount: string
  accountLast4: string
  accountHolder: string
}) {
  const config = await marketSettings()
  if (!marketMoney(input.amount) || input.amount < config.minWithdrawal)
    throw new TRPCError({ code: "BAD_REQUEST", message: `Số tiền rút tối thiểu ${config.minWithdrawal.toLocaleString("vi-VN")}đ` })
  return withMarketTransaction(async (session) => {
const account = await MarketSellerBalance.findOneAndUpdate({ storeId: input.storeId, sellerId: input.sellerId, available: { $gte: input.amount }, recoveryDebt: { $in: [0, null] } }, { $inc: { available: -input.amount, withdrawalHeld: input.amount } }, { new: true, session })
    if (!account)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Số dư Seller khả dụng không đủ" })
    const [withdrawal] = await MarketWithdrawal.create([{ ...input, status: "REQUESTED" }], { session })
    await MarketJournal.create([{
      eventKey: `withdraw:hold:${marketId(withdrawal._id)}`, storeId: input.storeId,
      debit: `seller:${marketId(input.storeId)}:available`, credit: `seller:${marketId(input.storeId)}:withdrawal-held`,
      amount: input.amount, note: "Giữ tiền chờ rút"
    }], { session })
    return { id: marketId(withdrawal._id) }
  })
}
/** Admin duyệt/từ chối/xác nhận đã thanh toán rút tiền thủ công. */
export async function decideMarketWithdrawal(input: {
  id: string
  action: "PROCESS" | "REJECT" | "PAID"
  note: string
  reference?: string
  adminId: Types.ObjectId
}) {
  const outcome = await withMarketTransaction(async (session) => {
    let recoveryBuyerIds: string[] = []
    const w = await MarketWithdrawal.findById(input.id).session(session)
    if (!w)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (input.action === "PROCESS") {
      if (w.status !== "REQUESTED")
        throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu không còn chờ xử lý" })
      const debt = await MarketSellerBalance.findOne({ storeId: w.storeId }).select("recoveryDebt").session(session)
      if ((debt?.recoveryDebt || 0) > 0)
throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gian hàng đang có công nợ hoàn tiền. Admin cần từ chối yêu cầu để ưu tiên thu hồi từ tiền đang giữ." })
      w.status = "PROCESSING"
      w.processedBy = input.adminId
    }
    else if (input.action === "REJECT") {
      if (w.status !== "REQUESTED")
        throw new TRPCError({ code: "CONFLICT", message: "Không thể từ chối khi đã bắt đầu chuyển tiền; phải đối soát thủ công" })
      const recovery = await recoverFromRejectedWithdrawal(session, w.storeId, w._id, w.amount)
      recoveryBuyerIds = recovery.buyerIds
      const b = await MarketSellerBalance.updateOne({
        storeId: w.storeId, withdrawalHeld: { $gte: w.amount },
        ...(recovery.recovered > 0 ? { recoveryDebt: { $gte: recovery.recovered } } : {})
      }, { $inc: { withdrawalHeld: -w.amount, available: recovery.available, recoveryDebt: -recovery.recovered } }, { session })
      if (b.modifiedCount !== 1)
        throw new Error("WITHDRAWAL_BALANCE_RECONCILIATION_REQUIRED")
      if (recovery.available > 0)
        await MarketJournal.create([{
          eventKey: `withdraw:reject:${input.id}`, storeId: w.storeId,
          debit: `seller:${marketId(w.storeId)}:withdrawal-held`, credit: `seller:${marketId(w.storeId)}:available`, amount: recovery.available,
          note: input.note.slice(0, 350)
        }], { session })
      w.status = "REJECTED"
      w.adminNote = recovery.recovered > 0
        ? `${input.note.trim()} · ${recovery.recovered}đ đã bù công nợ hoàn tiền cho Buyer`.slice(0, 1000)
        : input.note.trim()
    }
    else {
      if (w.status !== "PROCESSING" || !input.reference || input.reference.trim().length < 6 || input.note.trim().length < 10)
throw new TRPCError({ code: "CONFLICT", message: "Admin phải ghi chú xác minh tối thiểu 10 ký tự và nhập mã tham chiếu ngân hàng sau khi tự chuyển tiền" })
      const config = await marketSettings()
      if (needsSecondWithdrawalApproval(w.amount, config.dualApprovalThreshold, w.processedBy, input.adminId))
        throw new TRPCError({ code: "FORBIDDEN", message: "Khoản rút lớn cần Admin khác xác minh chuyển khoản, không được tự duyệt" })
const b = await MarketSellerBalance.updateOne({ storeId: w.storeId, withdrawalHeld: { $gte: w.amount } }, { $inc: { withdrawalHeld: -w.amount, totalPaidOut: w.amount } }, { session })
      if (b.modifiedCount !== 1)
        throw new Error("WITHDRAWAL_BALANCE_RECONCILIATION_REQUIRED")
      await MarketJournal.create([{
        eventKey: `withdraw:paid:${input.id}`, storeId: w.storeId,
        debit: `seller:${marketId(w.storeId)}:withdrawal-held`, credit: "platform:bank-payout", amount: w.amount,
        note: input.reference.slice(0, 160)
      }], { session })
      w.bankReference = input.reference.trim()
      w.paidApprovedBy = input.adminId
      w.status = "PAID"
    }
    if (input.action !== "REJECT")
      w.adminNote = input.note.trim()
    if (!w.processedBy)
      w.processedBy = input.adminId
    w.processedAt = new Date()
    await w.save({ session })
    return { status: w.status, recoveryBuyerIds }
  })
  for (const buyerId of outcome.recoveryBuyerIds)
    await notifyRecoveredBuyer(buyerId)
  return { status: outcome.status }
}

import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, protectedProcedure, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { encryptValue, decryptValue } from "@/lib/encryption"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { createForUser } from "@/services/notification.service"
import { MarketPostSettlementClaim } from "@/features/marketplace/recovery-models"
import { openPostSettlementRefund, cancelPostSettlementRefund } from "@/features/marketplace/post-settlement-recovery"
import { requireExtraEnabled } from "@/features/marketplace/extension-guards"
import { DEFAULT_ESCROW_HOURS, ESCROW_POLICY_VERSION } from "@/features/marketplace/escrow-policy.mjs"
import { MarketOrder, MarketStore } from "@/features/marketplace/models"
import { MarketWithdrawal, MarketSellerBalance, MarketSettings, MarketSettlement, MarketJournal, MarketFinanceSettingsAudit } from "@/features/marketplace/finance-models"
import { marketSettings, requestMarketWithdrawal, decideMarketWithdrawal, settleMarketOrder, refundMarketOrder,
  resolvePartialMarketRefund, resolveIncompleteMarketDelivery, withMarketTransaction } from "@/features/marketplace/finance"
const id = z.string().regex(/^[a-f\d]{24}$/i)
export const marketplaceFinanceRouter = createTRPCRouter({
  sellerOverview: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const store = await MarketStore.findOne({ ownerId: ctx.user._id }).lean()
    if (!store)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chưa có gian hàng được duyệt" })
    const [b, waiting, settled, withdrawals] = await Promise.all([
      MarketSellerBalance.findOne({ storeId: store._id }).lean(),
      MarketOrder.aggregate<{
        _id: string
        total: number
      }>([
        { $match: { storeId: store._id, status: { $in: ["DELIVERED", "DISPUTED"] }, paymentStatus: "CHARGED" } },
        { $group: { _id: "$status", total: { $sum: "$total" } } },
      ]),
      MarketSettlement.aggregate<{
        _id: null
        gross: number
        fee: number
        net: number
      }>([
        { $match: { storeId: store._id } }, { $group: { _id: null, gross: { $sum: "$gross" }, fee: { $sum: "$fee" }, net: { $sum: "$net" } } },
      ]),
      MarketWithdrawal.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(50).lean(),
    ])
    return {
      storeId: String(store._id), available: b?.available || 0, withdrawalHeld: b?.withdrawalHeld || 0,
      recoveryDebt: b?.recoveryDebt || 0,
      totalPaidOut: b?.totalPaidOut || 0, awaitingSettlement: waiting.find(x => x._id === "DELIVERED")?.total || 0,
      disputed: waiting.find(x => x._id === "DISPUTED")?.total || 0,
      settledGross: settled[0]?.gross || 0, settledFees: settled[0]?.fee || 0, settledNet: settled[0]?.net || 0,
      withdrawals: withdrawals.map(w => ({
        id: String(w._id), amount: w.amount, bankName: w.bankName,
        accountLast4: w.accountLast4, status: w.status, bankReference: w.bankReference,
        adminNote: w.adminNote, processedBy: w.processedBy ? String(w.processedBy) : null,
        paidApprovedBy: w.paidApprovedBy ? String(w.paidApprovedBy) : null, createdAt: w.createdAt
      })),
    }
  }),
  myRecoveryClaims: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const store = await MarketStore.findOne({ ownerId: ctx.user._id, ownerType: "SELLER" }).lean()
    if (!store)
      throw new TRPCError({ code: "FORBIDDEN" })
    const claims = await MarketPostSettlementClaim.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(50).lean()
    return claims.map(c => ({
      id: String(c._id), orderId: String(c.orderId),
      sellerShare: c.sellerShare, collectedSeller: c.collectedSeller,
      status: c.status, createdAt: c.createdAt, reason: c.reason, cancelledReason: c.cancelledReason || ""
    }))
  }),
  requestWithdrawal: protectedProcedure.input(z.object({
    amount: z.number().int().min(1000).max(1000000000),
    bankName: z.string().trim().min(2).max(100),
    accountNumber: z.string().trim().regex(/^[0-9]{6,25}$/, "Số tài khoản không hợp lệ"),
    accountHolder: z.string().trim().min(3).max(150),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.withdraw.request", String(ctx.user._id)), "seller withdrawal")
    await connectDB()
    const store = await MarketStore.findOne({ ownerId: ctx.user._id, status: "ACTIVE" })
    if (!store)
      throw new TRPCError({ code: "FORBIDDEN", message: "Gian hàng không hoạt động" })
    const securedAccount = encryptValue(input.accountNumber)
    if (!securedAccount)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không thể mã hóa tài khoản nhận tiền" })
    return requestMarketWithdrawal({
      storeId: store._id, sellerId: ctx.user._id, amount: input.amount,
      bankName: input.bankName, encryptedAccount: securedAccount,
      accountLast4: input.accountNumber.slice(-4), accountHolder: input.accountHolder
    })
  }),
})
export const adminMarketplaceFinanceRouter = createTRPCRouter({
  settings: adminProcedure.query(async () => { await connectDB(); return marketSettings() }),
  // Every finance-policy change is reviewed, reasoned and atomically audited.
  updateSettings: adminProcedure.input(z.object({
    commissionBps: z.number().int().min(0).max(3000),
    reviewHours: z.number().int().min(24).max(720), minWithdrawal: z.number().int().min(1000).max(100000000),
    dualApprovalThreshold: z.number().int().min(1000000).max(1000000000).default(10000000),
    affiliateFeeShareBps: z.number().int().min(0).max(3000).default(2000),
    reason: z.string().trim().min(12).max(1000),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.finance.settings", String(ctx.user._id)), "finance policy update")
    await connectDB()
    const { reason, ...requested } = input
    return withMarketTransaction(async (session) => {
      const beforeModel = await MarketSettings.findOne({ key: "global" }).session(session).lean()
      const before = {
        commissionBps: beforeModel?.commissionBps ?? 500,
        reviewHours: beforeModel?.escrowPolicyVersion === ESCROW_POLICY_VERSION ? beforeModel.reviewHours : DEFAULT_ESCROW_HOURS,
        minWithdrawal: beforeModel?.minWithdrawal ?? 50000,
        dualApprovalThreshold: beforeModel?.dualApprovalThreshold ?? 10000000,
        affiliateFeeShareBps: beforeModel?.affiliateFeeShareBps ?? 2000,
      }
      await MarketSettings.updateOne({ key: "global" }, { $set: { ...requested, escrowPolicyVersion: ESCROW_POLICY_VERSION } },
        { upsert: true, runValidators: true, session })
      await MarketFinanceSettingsAudit.create([{ adminId: ctx.user._id, before, after: requested, reason }], { session })
      return { ok: true }
    })
  }),
  financeSettingsAudit: adminProcedure.query(async () => {
    await connectDB()
    return (await MarketFinanceSettingsAudit.find().sort({ createdAt: -1 }).limit(30).lean()).map(row => ({
      adminId: String(row.adminId), reason: row.reason, before: row.before, after: row.after, changedAt: row.createdAt,
    }))
  }),
  withdrawals: adminProcedure.input(z.object({
    status: z.enum(["ALL", "REQUESTED", "PROCESSING", "PAID",
      "REJECTED"]).default("REQUESTED")
  }).prefault({})).query(async ({ input }) => {
    await connectDB()
    const filter = input.status === "ALL" ? {} : { status: input.status }
    const list = await MarketWithdrawal.find(filter).select("+encryptedAccount").sort({ createdAt: -1 }).limit(150).lean()
    return list.map(w => ({
      id: String(w._id), storeId: String(w.storeId), sellerId: String(w.sellerId),
      amount: w.amount, bankName: w.bankName, accountNumber: decryptValue(w.encryptedAccount),
      accountHolder: w.accountHolder, status: w.status, bankReference: w.bankReference,
      adminNote: w.adminNote, processedBy: w.processedBy ? String(w.processedBy) : null,
      paidApprovedBy: w.paidApprovedBy ? String(w.paidApprovedBy) : null, createdAt: w.createdAt
    }))
  }),
  decideWithdrawal: adminProcedure.input(z.object({
    id, action: z.enum(["PROCESS", "REJECT", "PAID"]),
    note: z.string().trim().max(1000).default(""), reference: z.string().trim().max(160).optional()
  })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.withdraw.review", String(ctx.user._id)), "admin seller withdrawal")
    await connectDB()
    const result = await decideMarketWithdrawal({ ...input, adminId: ctx.user._id })
    const withdrawal = await MarketWithdrawal.findById(input.id).select("sellerId").lean()
    if (withdrawal)
      void createForUser(withdrawal.sellerId, {
        type: "system",
title: result.status === "PAID" ? "Yêu cầu rút tiền đã chuyển khoản" : result.status === "REJECTED" ? "Yêu cầu rút tiền bị từ chối" : "Yêu cầu rút tiền đang xử lý",
        content: input.note, link: "/seller/finance"
      })
    return result
  }),
  decideDispute: adminProcedure.input(z.object({
    id, decision: z.enum(["REFUND", "RELEASE"]),
    note: z.string().trim().min(12).max(1000)
  })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.dispute.resolve", String(ctx.user._id)), "market dispute resolution")
    await connectDB()
    const o = await MarketOrder.findById(input.id).lean()
    if (!o || o.status !== "DISPUTED")
      throw new TRPCError({ code: "CONFLICT", message: "Chỉ xử lý đơn đang tranh chấp" })
    if (input.decision === "RELEASE") {
      // A dismissal of a dispute is NOT an authorization to bypass escrow.
      const resolved = await MarketOrder.findOneAndUpdate({ _id: input.id, status: "DISPUTED", paymentStatus: "CHARGED" },
        { $set: { status: "DELIVERED", disputeResolvedAt: new Date(), disputeResolvedBy: ctx.user._id,
          disputeResolutionNote: input.note } }, { new: true })
      if (!resolved) throw new TRPCError({ code: "CONFLICT", message: "Tranh chấp đã đổi trạng thái" })
      void createForUser(resolved.buyerId, { type: "order", title: "Khiếu nại đã được xử lý",
        content: "Đơn tiếp tục được bảo vệ đến thời hạn giữ tiền đã ghi nhận.", link: `/customer/orders/${input.id}` })
      return { ok: true, pendingEscrow: true, reviewDeadlineAt: resolved.reviewDeadlineAt ?? null }
    }
    return refundMarketOrder(input.id, input.note)
  }),
  reconcilePartiallyDelivered: adminProcedure.input(z.object({ id, note: z.string().trim().min(12).max(1000) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("market.partialDelivery.reconcile", String(ctx.user._id)), "reconcile delivery")
      await connectDB()
      const result = await resolveIncompleteMarketDelivery(input.id, input.note, String(ctx.user._id))
      const order = await MarketOrder.findById(input.id).select("buyerId sellerId").lean()
      if (order) {
        void createForUser(order.buyerId, {
          type: "order", title: "Đơn giao từng phần đã được đối soát",
          content: `Đã giải phóng ${result.released.toLocaleString("vi-VN")}đ tiền chưa giao`, link: `/customer/orders/${input.id}`
        })
void createForUser(order.sellerId, { type: "order", title: "Đối soát đơn giao từng phần", content: "Xem số lượng thực giao và quyết toán sau thời hạn kiểm tra", link: "/seller/orders" })
      }
      return result
    }),
  partialRefundDispute: adminProcedure.input(z.object({
    id, amount: z.number().int().min(1000).max(1000000000),
    note: z.string().trim().min(12).max(1000)
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.dispute.partial", String(ctx.user._id)), "market partial dispute")
    await connectDB()
    const result = await resolvePartialMarketRefund(input.id, input.amount, input.note, String(ctx.user._id))
    const order = await MarketOrder.findById(input.id).select("buyerId sellerId").lean()
    if (order) {
void createForUser(order.buyerId, { type: "order", title: "Đơn MMO được hoàn một phần", content: `Số tiền đã hoàn: ${result.refunded.toLocaleString("vi-VN")}đ`, link: `/customer/orders/${input.id}` })
      if (String(order.sellerId) !== String(order.buyerId))
void createForUser(order.sellerId, { type: "order", title: "Đơn MMO đã được đối soát một phần", content: "Xem quyết toán và kết quả tranh chấp", link: "/seller/finance" })
    }
    return result
  }),
  postSettlementClaims: adminProcedure.query(async () => {
    await connectDB()
    const docs = await MarketPostSettlementClaim.find().sort({ createdAt: -1 }).limit(100).lean()
    return docs.map(c => ({
      id: String(c._id), orderId: String(c.orderId), storeId: String(c.storeId),
      sellerId: String(c.sellerId), buyerId: String(c.buyerId), approvedBy: String(c.approvedBy),
      refundAmount: c.refundAmount, sellerShare: c.sellerShare, collectedSeller: c.collectedSeller,
      remaining: Math.max(0, c.sellerShare - c.collectedSeller), status: c.status, reason: c.reason,
      cancelledReason: c.cancelledReason || "", cancelledBy: c.cancelledBy ? String(c.cancelledBy) : "", createdAt: c.createdAt
    }))
  }),
  cancelPostSettlementRefund: adminProcedure.input(z.object({
    claimId: id,
    reason: z.string().trim().min(12).max(1000)
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.cancelRecovery", String(ctx.user._id)), "admin cancel recovery")
    await connectDB() // Existing claims must remain manageable even when new claims are disabled.
    return cancelPostSettlementRefund({ claimId: input.claimId, reason: input.reason, adminId: ctx.user._id })
  }),
  postSettlementRefund: adminProcedure.input(z.object({
    orderId: id,
    amount: z.number().int().min(1000).max(5000000), reason: z.string().trim().min(12).max(1000)
  }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("market.postSettlementRefund", String(ctx.user._id)), "admin settled refund")
      await connectDB()
      await requireExtraEnabled("postSettlementRecovery")
      const result = await openPostSettlementRefund({
        orderId: input.orderId, refundAmount: input.amount,
        reason: input.reason, adminId: ctx.user._id
      })
      // No wallet credit is claimed before the recovery is completely funded.
      return result
    }),
ledger: adminProcedure.input(z.object({ storeId: id.optional(), limit: z.number().int().min(1).max(200).default(50) }).prefault({})).query(async ({ input }) => {
    await connectDB()
    const rows = await MarketJournal.find(input.storeId ? { storeId: input.storeId } : {}).sort({ createdAt: -1 }).limit(input.limit).lean()
    return rows.map(j => ({
      id: String(j._id), eventKey: j.eventKey, debit: j.debit, credit: j.credit,
      amount: j.amount, createdAt: j.createdAt, orderId: j.orderId ? String(j.orderId) : null
    }))
  }),
})

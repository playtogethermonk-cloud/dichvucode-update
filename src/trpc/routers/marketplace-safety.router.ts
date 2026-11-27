import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { createTRPCRouter, adminProcedure, protectedProcedure, loggedProcedure } from '../init'
import { connectDB } from '@/lib/db'
import { consumeRateLimit, mutationLimiter, composeKey } from '@/lib/rate-limit'
import { MarketStore, MarketOrder, MarketStock } from '@/features/marketplace/models'
import { MarketRiskCase } from '@/features/marketplace/risk-case-models'
import { MarketOrderAttachment } from '@/features/marketplace/extension-models'
import { MarketReview } from '@/features/marketplace/trust-models'
import { requireOrderParticipant, requireStoreRole } from '@/features/marketplace/extension-guards'
import { getSellerReputation } from '@/features/marketplace/trust-safety'
import { MarketSellerSanction, MarketReputationAdjustment, MarketEvidence } from '@/features/marketplace/trust-safety-models'
import { proRataRefundQuote, sanctionEffect } from '@/features/marketplace/trust-safety-policy.mjs'
import { createForUser } from '@/services/notification.service'

const id = z.string().regex(/^[a-f0-9]{24}$/i)
const explanation = z.string().trim().min(12).max(1200)
const rate = (label: string, userId: unknown) => consumeRateLimit(mutationLimiter,
  composeKey(label, String(userId)), 'Marketplace Trust & Safety')
const isActive = (s: { status: string; expiresAt?: Date | null }) => s.status === 'ACTIVE' && (!s.expiresAt || new Date(s.expiresAt) > new Date())
const sanctionView = (s: any) => ({ id: String(s._id), caseId: String(s.caseId), storeId: String(s.storeId),
  level: s.level, effect: s.effect, status: isActive(s) ? 'ACTIVE' : s.status === 'REVOKED' ? 'REVOKED' : 'EXPIRED',
  reason: s.reason, createdAt: s.createdAt, expiresAt: s.expiresAt || null, revokedAt: s.revokedAt || null, revokeReason: s.revokeReason || '' })
const evidenceView = (e: any) => ({ id: String(e._id), orderId: String(e.orderId), kind: e.kind, actor: e.actor,
  note: e.note, attachmentId: e.attachmentId ? String(e.attachmentId) : null, createdAt: e.createdAt,
  contentHash: e.contentHash || null })

export const marketplaceSafetyRouter = createTRPCRouter({
  publicReputation: loggedProcedure.input(z.object({ slug: z.string().min(3).max(60) })).query(async ({ input }) => {
    await connectDB()
    const store = await MarketStore.findOne({ slug: input.slug, ownerType: 'SELLER', status: 'ACTIVE' }).select('_id').lean()
    if (!store) throw new TRPCError({ code: 'NOT_FOUND' })
    const { adjustments, ...publicStats } = await getSellerReputation(store._id)
    return publicStats // Never show admin case details publicly.
  }),
  myTrust: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await requireStoreRole(String(ctx.user._id))
    const [score, sanctions] = await Promise.all([getSellerReputation(store._id),
      MarketSellerSanction.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(40).lean()])
    return { score, sanctions: sanctions.map(sanctionView) }
  }),
  evidenceAttachmentOptions: protectedProcedure.input(z.object({ orderId: id })).query(async ({ ctx, input }) => {
    await connectDB()
    await requireOrderParticipant(input.orderId, String(ctx.user._id))
    const docs = await MarketOrderAttachment.find({ orderId: input.orderId, senderId: ctx.user._id,
      mimeType: { $in: ['image/png','image/jpeg','image/webp'] } })
      .select('_id fileName createdAt').sort({ createdAt: -1 }).limit(40).lean()
    return docs.map(d => ({ id: String(d._id), fileName: d.fileName, createdAt: d.createdAt }))
  }),
  myEvidence: protectedProcedure.input(z.object({ orderId: id })).query(async ({ ctx, input }) => {
    await connectDB()
    await requireOrderParticipant(input.orderId, String(ctx.user._id))
    const items = await MarketEvidence.find({ orderId: input.orderId }).sort({ createdAt: 1 }).limit(120).lean()
    return items.map(evidenceView)
  }),
  submitEvidence: protectedProcedure.input(z.object({ orderId: id,
    kind: z.enum(['SCREENSHOT', 'DELIVERY', 'CONVERSATION', 'OTHER']),
    attachmentId: id.optional(), note: z.string().trim().min(12).max(1500) }).strict()).mutation(async ({ ctx, input }) => {
    await rate('market.safety.evidence', ctx.user._id)
    await connectDB()
    const order = await requireOrderParticipant(input.orderId, String(ctx.user._id))
    if (String(order.buyerId) !== String(ctx.user._id) && String(order.sellerId) !== String(ctx.user._id))
      throw new TRPCError({ code: 'FORBIDDEN', message: 'Chỉ Buyer hoặc Seller trực tiếp được gửi bằng chứng' })
    if (!['DELIVERED','COMPLETED','DISPUTED'].includes(order.status))
      throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Chỉ lưu bằng chứng cho đơn đã giao hoặc đang khiếu nại' })
    if (await MarketEvidence.countDocuments({ orderId: order._id }) >= 100)
      throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Đã đạt giới hạn bằng chứng' })
    let attachment: { _id: unknown; contentHash: string } | null = null
    if (input.attachmentId) {
      attachment = await MarketOrderAttachment.findOne({ _id: input.attachmentId, orderId: order._id,
        senderId: ctx.user._id, mimeType: { $in: ['image/png','image/jpeg','image/webp'] } }).select('_id contentHash').lean()
      if (!attachment) throw new TRPCError({ code: 'FORBIDDEN', message: 'Tệp không thuộc đơn hoặc bạn không phải người tải lên' })
    }
    // Text metadata is not itself evidence of payment, delivery or a valid refund.
    try {
      const doc = await MarketEvidence.create({ orderId: order._id, storeId: order.storeId, createdBy: ctx.user._id,
        actor: String(order.buyerId) === String(ctx.user._id) ? 'BUYER' : 'SELLER',
        kind: input.kind, attachmentId: attachment?._id, contentHash: attachment?.contentHash, note: input.note })
      return { id: String(doc._id) }
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new TRPCError({ code: 'CONFLICT', message: 'Tệp này đã được đưa vào hồ sơ bằng chứng' })
      throw error
    }
  }),
  refundQuote: protectedProcedure.input(z.object({ orderId: id })).query(async ({ ctx, input }) => {
    await connectDB()
    const order = await requireOrderParticipant(input.orderId, String(ctx.user._id))
    if (order.paymentStatus !== 'CHARGED' || !order.serviceDurationDays || !order.deliveredAt)
      return { eligible: false as const, reason: 'Đơn không có thời hạn dịch vụ được xác lập và bàn giao' }
    const started = new Date(order.deliveredAt)
    const ended = new Date(started.getTime() + order.serviceDurationDays * 86400000)
    const quote = proRataRefundQuote({ paidVnd: order.total, durationDays: order.serviceDurationDays,
      startedAt: started, endAt: ended, alreadyRefunded: order.refundedAmount || 0 })
    return { eligible: true as const, ...quote, startedAt: started, endsAt: ended,
      warning: 'Chỉ là ước tính. Hoàn tiền cần bằng chứng lỗi và Admin xử lý; escrow 7 ngày không thay đổi.' }
  })
})

export const adminMarketplaceSafetyRouter = createTRPCRouter({
  integritySignals: adminProcedure.query(async () => {
    await connectDB()
    const since = new Date(Date.now() - 30 * 86400000)
    const [duplicateStock, reviewBursts] = await Promise.all([
      MarketStock.aggregate<{ _id: unknown; count: number }>([
        { $match: { createdAt: { $gte: since }, status: { $in: ['AVAILABLE','RESERVED','DELIVERED'] } } },
        { $sort: { createdAt: -1 } }, { $limit: 100000 },
        { $group: { _id: '$contentHash', shops: { $addToSet: '$storeId' } } },
        { $match: { 'shops.1': { $exists: true } } },
        { $unwind: '$shops' }, { $group: { _id: '$shops', count: { $sum: 1 } } },
        { $sort: { count: -1 } }, { $limit: 30 },
      ]).option({ allowDiskUse: true }),
      MarketReview.aggregate<{ _id: unknown; count: number }>([
        { $match: { createdAt: { $gte: since }, hidden: false, stars: 5 } },
        { $group: { _id: { store: '$storeId', buyer: '$buyerId',
          day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } } }, count: { $sum: 1 } } },
        { $match: { count: { $gte: 4 } } },
        { $group: { _id: '$_id.store', count: { $sum: 1 } } },
        { $sort: { count: -1 } }, { $limit: 30 },
      ])
    ])
    return { duplicateStock: duplicateStock.map(x => ({ storeId: String(x._id), sharedHashGroups: x.count })),
      reviewBursts: reviewBursts.map(x => ({ storeId: String(x._id), suspiciousBuyerDays: x.count })),
      warning: 'Kho được lấy mẫu tối đa 100.000 dòng mới nhất trong 30 ngày. Chỉ là tín hiệu để Admin kiểm tra; không tự động khóa tiền.' }
  }),
  sanctions: adminProcedure.input(z.object({ storeId: id.optional() }).default({})).query(async ({ input }) => {
    await connectDB()
    return (await MarketSellerSanction.find(input.storeId ? { storeId: input.storeId } : {}).sort({ createdAt: -1 }).limit(150).lean())
      .map(sanctionView)
  }),
  issueSanction: adminProcedure.input(z.object({ caseId: id, level: z.number().int().min(1).max(4),
    reason: explanation, durationDays: z.number().int().min(1).max(365).optional(),
    acknowledgement: z.literal('HUMAN_REVIEW_CONFIRMED') }).strict()).mutation(async ({ ctx, input }) => {
    await rate('market.safety.sanction', ctx.user._id)
    await connectDB()
    const riskCase = await MarketRiskCase.findOne({ _id: input.caseId, status: 'RESOLVED' }).lean()
    if (!riskCase) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Cần kết luận hồ sơ rủi ro trước khi xử phạt' })
    if (await MarketSellerSanction.exists({ caseId: riskCase._id }))
      throw new TRPCError({ code: 'CONFLICT', message: 'Hồ sơ đã có quyết định xử phạt' })
    const effect = sanctionEffect(input.level)
    const expiresAt = input.level === 4 ? undefined : new Date(Date.now() + (input.durationDays ||
      (input.level === 1 ? 3 : input.level === 2 ? 14 : 30)) * 86400000)
    try {
      const sanction = await MarketSellerSanction.create({ storeId: riskCase.storeId, caseId: riskCase._id,
        issuedBy: ctx.user._id, level: input.level, effect, reason: input.reason, expiresAt })
      const store = await MarketStore.findById(riskCase.storeId).select('ownerId').lean()
      if (store?.ownerId) void createForUser(store.ownerId, { type: 'system', title: 'VNHost có quyết định xử lý gian hàng',
        content: 'Xem lý do, thời hạn và quyền kháng nghị tại Trung tâm Seller', link: '/seller/risk' }).catch(() => {})
      return { id: String(sanction._id), effect, expiresAt: expiresAt || null }
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new TRPCError({ code: 'CONFLICT' })
      throw error
    }
  }),
  revokeSanction: adminProcedure.input(z.object({ sanctionId: id, reason: explanation }).strict()).mutation(async ({ ctx, input }) => {
    await rate('market.safety.revoke', ctx.user._id)
    await connectDB()
    const updated = await MarketSellerSanction.findOneAndUpdate({ _id: input.sanctionId, status: 'ACTIVE' },
      { $set: { status: 'REVOKED', revokedBy: ctx.user._id, revokedAt: new Date(), revokeReason: input.reason } }, { new: true })
    if (!updated) throw new TRPCError({ code: 'CONFLICT', message: 'Quyết định không còn hiệu lực' })
    return { ok: true }
  }),
  adjustReputation: adminProcedure.input(z.object({ caseId: id, delta: z.number().int().min(-25).max(25).refine(v => v !== 0),
    reason: explanation }).strict()).mutation(async ({ ctx, input }) => {
    await rate('market.safety.score', ctx.user._id)
    await connectDB()
    const riskCase = await MarketRiskCase.findOne({ _id: input.caseId, status: 'RESOLVED' }).lean()
    if (!riskCase) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Chỉ điều chỉnh điểm sau khi hồ sơ được kết luận' })
    try {
      await MarketReputationAdjustment.create({ storeId: riskCase.storeId, caseId: riskCase._id,
        issuedBy: ctx.user._id, delta: input.delta, reason: input.reason })
      return { ok: true }
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new TRPCError({ code: 'CONFLICT', message: 'Hồ sơ đã được dùng để điều chỉnh điểm' })
      throw error
    }
  }),
  orderEvidence: adminProcedure.input(z.object({ orderId: id })).query(async ({ input }) => {
    await connectDB()
    return (await MarketEvidence.find({ orderId: input.orderId }).sort({ createdAt: 1 }).limit(120).lean()).map(evidenceView)
  }),
  refundQuote: adminProcedure.input(z.object({ orderId: id })).query(async ({ input }) => {
    await connectDB()
    const order = await MarketOrder.findById(input.orderId).lean()
    if (!order) throw new TRPCError({ code: 'NOT_FOUND' })
    if (order.paymentStatus !== 'CHARGED' || !order.serviceDurationDays || !order.deliveredAt) return { eligible: false as const, reason: 'Không có dữ liệu thời hạn dịch vụ' }
    const startedAt = new Date(order.deliveredAt)
    return { eligible: true as const, ...proRataRefundQuote({ paidVnd: order.total, durationDays: order.serviceDurationDays,
      startedAt, endAt: new Date(startedAt.getTime() + order.serviceDurationDays * 86400000),
      alreadyRefunded: order.refundedAmount || 0 }),
      notice: 'Đề xuất tham khảo, không tự hoàn tiền. Dùng quy trình hoàn tiền có nhật ký hiện tại.' }
  })
})

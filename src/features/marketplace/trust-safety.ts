import { TRPCError } from '@trpc/server'
import { MarketSellerSanction } from './trust-safety-models'
import { reputationScore, sanctionBlocks } from './trust-safety-policy.mjs'
import { MarketOrder } from './models'
import { MarketReview } from './trust-models'
import { MarketReputationAdjustment } from './trust-safety-models'
import { Types, type ClientSession } from 'mongoose'

/** Query within checkout transaction; no access to financial wallet balances. */
export async function assertMarketplaceSellerAction(storeId: Types.ObjectId | string, action: 'LIST' | 'SELL', session?: ClientSession) {
  let query = MarketSellerSanction.find({ storeId, status: 'ACTIVE', effect: { $in: ['LISTING_PAUSE', 'SELLING_PAUSE'] },
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }] })
  if (session) query = query.session(session)
  const sanctions = await query.lean()
  if (sanctionBlocks(action, sanctions)) throw new TRPCError({ code: 'FORBIDDEN',
    message: 'Gian hàng bị tạm hạn chế theo quyết định của Admin. Xem hồ sơ và quyền kháng nghị.' })
}

/** Grounded metrics from completed/charged orders, verified reviews and audited human cases.
 * Capped at 5 purchases per buyer per calendar day to discourage low-cost self-boosting.
 * Advisory only: score must not automatically confiscate money or close an account.
 */
export async function getSellerReputation(storeId: Types.ObjectId | string) {
  const sid = typeof storeId === 'string' ? new Types.ObjectId(storeId) : storeId
  const since = new Date(Date.now() - 180 * 86400000)
  const [sales, reviews, late, adjustmentTotals, adjustments] = await Promise.all([
    MarketOrder.aggregate<{ _id: null; count: number }>([
      { $match: { storeId: sid, status: 'COMPLETED', paymentStatus: 'CHARGED', createdAt: { $gte: since } } },
      { $group: { _id: { buyer: '$buyerId', day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } } }, count: { $sum: 1 } } },
      { $group: { _id: null, count: { $sum: { $min: ['$count', 5] } } } },
    ]),
    MarketReview.aggregate<{ _id: number; count: number }>([
      { $match: { storeId: sid, hidden: false, createdAt: { $gte: since } } },
      { $group: { _id: { stars: '$stars', buyer: '$buyerId', day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } } }, count: { $sum: 1 } } },
      { $group: { _id: '$_id.stars', count: { $sum: { $min: ['$count', 3] } } } }
    ]),
    MarketOrder.countDocuments({ storeId: sid, deliveryMode: 'MANUAL', createdAt: { $gte: since },
      status: { $in: ['DELIVERED','COMPLETED'] }, deadlineAt: { $exists: true }, deliveredAt: { $exists: true },
      $expr: { $gt: ['$deliveredAt', '$deadlineAt'] } }),
    // Sum the complete audit trail, not only the latest N records; historical points must not disappear.
    MarketReputationAdjustment.aggregate<{ _id: null; delta: number }>([
      { $match: { storeId: sid } }, { $group: { _id: null, delta: { $sum: '$delta' } } }
    ]),
    MarketReputationAdjustment.find({ storeId: sid }).sort({ createdAt: -1 }).limit(30).lean()
  ])
  const fiveStars = reviews.find(x => x._id === 5)?.count || 0
  const lowStars = reviews.filter(x => x._id <= 2).reduce((a, x) => a + x.count, 0)
  const manualDelta = adjustmentTotals[0]?.delta || 0
  const metrics = { completed: sales[0]?.count || 0, fiveStars, lowStars, late,
    sellerLostDisputes: 0, manualDelta } // dispute loss requires audited decision, never inferred from report alone
  return { ...reputationScore(metrics), metrics, windowDays: 180,
    adjustments: adjustments.map(x => ({ delta: x.delta, reason: x.reason, createdAt: x.createdAt, caseId: String(x.caseId) })) }
}

/** Allocate at most 30% of a REAL platform commission; never consume Seller proceeds. */
export function marketAffiliateAward(fee, shareBps, referrerId, buyerId, sellerId) {
  if (!Number.isSafeInteger(fee) || fee < 0 || !Number.isInteger(shareBps) ||
      shareBps < 0 || shareBps > 3000) throw new RangeError('INVALID_AFFILIATE_FEE_SHARE')
  if (!referrerId || String(referrerId) === String(buyerId) || String(referrerId) === String(sellerId)) return 0
  return Math.floor(fee * shareBps / 10000)
}

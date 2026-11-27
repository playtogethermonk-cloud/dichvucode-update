/** Calculate the split of a refund after a Seller order has already been settled.
 * Refunds are buyer-facing VND integers. Platform absorbs its proportional fee;
 * Seller is liable only for its proportional net receipt. No float wallet credits.
 */
export function planPostSettlementRecovery(gross, sellerNet, refundAmount) {
  if (![gross, sellerNet, refundAmount].every(Number.isSafeInteger) ||
      gross < 1000 || sellerNet <= 0 || sellerNet > gross ||
      refundAmount < 1000 || refundAmount > gross || refundAmount > 5_000_000)
    throw new RangeError('INVALID_RECOVERY_PLAN')
  const sellerShare = Math.floor(refundAmount * sellerNet / gross)
  const platformShare = refundAmount - sellerShare
  if (sellerShare <= 0 || sellerShare > sellerNet || platformShare < 0 ||
      !Number.isSafeInteger(sellerShare) || !Number.isSafeInteger(platformShare))
    throw new RangeError('INVALID_RECOVERY_PLAN')
  return {refundAmount, sellerShare, platformShare}
}
/** Seller income is collected for recovery before becoming withdrawable. */
export function planRecoveryCollection(owed, alreadyCollected, available) {
  if (![owed, alreadyCollected, available].every(Number.isSafeInteger) ||
      owed <= 0 || alreadyCollected < 0 || alreadyCollected > owed || available < 0)
    throw new RangeError('INVALID_COLLECTION')
  const collect = Math.min(owed - alreadyCollected, available)
  return {collect, remaining: owed - alreadyCollected - collect,
    availableAfter: available - collect, complete: owed === alreadyCollected + collect}
}

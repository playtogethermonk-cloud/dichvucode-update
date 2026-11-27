/** Pure financial guard: money amounts are integer VND, no floating point. */
export function planPartialDisputeRefund(total, refund, feeBps, official = false) {
  if (!Number.isSafeInteger(total) || total < 2000 || !Number.isSafeInteger(refund) ||
      refund < 1000 || refund >= total || !Number.isInteger(feeBps) || feeBps < 0 || feeBps > 3000)
    throw new RangeError('INVALID_PARTIAL_REFUND')
  const gross = total - refund
  const fee = Math.floor(gross * (official ? 0 : feeBps) / 10000)
  const net = gross - fee
  if (!Number.isSafeInteger(net) || net < 1) throw new RangeError('INVALID_PARTIAL_REFUND')
  return { gross, refund, fee, net, feeBps: official ? 0 : feeBps }
}

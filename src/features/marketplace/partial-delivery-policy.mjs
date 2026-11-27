/** Plan manual delivery batches without altering escrow until completion. */
export function planDeliveryBatch(ordered, alreadyDelivered, batch) {
  if (![ordered, alreadyDelivered, batch].every(Number.isSafeInteger) || ordered < 2 || ordered > 50 ||
      alreadyDelivered < 0 || alreadyDelivered >= ordered || batch < 1 || alreadyDelivered + batch > ordered)
    throw new RangeError('INVALID_DELIVERY_BATCH')
  return { delivered: alreadyDelivered + batch, remaining: ordered - alreadyDelivered - batch,
    complete: alreadyDelivered + batch === ordered }
}
export function planIncompleteDeliveryPayment(quantity, delivered, total) {
  if (![quantity,delivered,total].every(Number.isSafeInteger) || quantity < 2 || delivered < 1 ||
      delivered >= quantity || total < quantity || total % quantity !== 0)
    throw new RangeError('INVALID_PARTIAL_DELIVERY_PAYMENT')
  const unit = total / quantity
  return { charged: unit * delivered, released: total - unit * delivered }
}

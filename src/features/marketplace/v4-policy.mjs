/** Pure, side-effect free Marketplace 4.0 calculations. No client-supplied price is trusted. */
export function validateWholesaleTiers(tiers, listPrice) {
  if (!Array.isArray(tiers) || tiers.length > 10 || !Number.isSafeInteger(listPrice) || listPrice < 1000) return false
  let previousQty = 1, previousPrice = listPrice
  for (const tier of tiers) {
    if (!Number.isSafeInteger(tier.minQuantity) || tier.minQuantity <= previousQty || tier.minQuantity > 500 ||
        !Number.isSafeInteger(tier.unitPrice) || tier.unitPrice < 1000 || tier.unitPrice >= previousPrice) return false
    previousQty = tier.minQuantity; previousPrice = tier.unitPrice
  }
  return true
}
export function wholesaleUnitPrice(basePrice, quantity, tiers) {
  if (!Number.isSafeInteger(basePrice) || basePrice < 1000 || !Number.isSafeInteger(quantity) || quantity < 1) throw Error("INVALID_PRICE_OR_QUANTITY")
  if (!validateWholesaleTiers(tiers, basePrice)) throw Error("INVALID_WHOLESALE_TIERS")
  return tiers.reduce((price, tier) => quantity >= tier.minQuantity ? tier.unitPrice : price, basePrice)
}
export function checkPriceBounds(price, minPrice, maxPrice) {
  return [price, minPrice, maxPrice].every(Number.isSafeInteger) && minPrice >= 1000 &&
    minPrice <= maxPrice && price >= minPrice && price <= maxPrice
}
export function nextRecurringDate(dueAt, intervalDays) {
  const previous = new Date(dueAt).getTime()
  if (!Number.isSafeInteger(intervalDays) || intervalDays < 1 || intervalDays > 365 || !Number.isFinite(previous)) throw Error("BAD_RECURRING_INTERVAL")
  return new Date(previous + intervalDays * 86400000)
}

/**
 * Check whether a VNHOST coupon may be used for a purchase scope.
 * SMM deliberately opts out of legacy `all` coupons so that older promotions
 * cannot silently grant discounts on a newly added business line.
 * Keep legacy behavior for every other scope (including old null scopes).
 */
export function couponScopeAllowsPurchase(couponScope: string | null | undefined, requestedScope: string): boolean {
  if (requestedScope === "smm") return couponScope === "smm"
  return !couponScope || couponScope === "all" || couponScope === requestedScope
}

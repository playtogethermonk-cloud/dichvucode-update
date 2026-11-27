/** Pricing tiers only reduce provider markup; they never lower price below supplier cost. */
export const SMM_CUSTOMER_TIERS = ["STANDARD", "VIP", "CTV", "AGENCY"] as const
export type SmmCustomerTier = typeof SMM_CUSTOMER_TIERS[number]
export interface SmmTierDiscounts {
  vipDiscountBps?: number
  ctvDiscountBps?: number
  agencyDiscountBps?: number
}
export function assertTierDiscounts(discounts: Required<SmmTierDiscounts>): void {
  const { vipDiscountBps, ctvDiscountBps, agencyDiscountBps } = discounts
  const valid = [vipDiscountBps, ctvDiscountBps, agencyDiscountBps].every(v => Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000)
  if (!valid || vipDiscountBps > ctvDiscountBps || ctvDiscountBps > agencyDiscountBps) {
    throw new Error("Chiết khấu markup phải tăng dần: VIP ≤ CTV ≤ AGENCY")
  }
}
export function effectiveMarkupBps(markupBps: number, tier: SmmCustomerTier, discounts: SmmTierDiscounts): number {
  if (!Number.isSafeInteger(markupBps) || markupBps < 0 || markupBps > 1_000_000) throw new Error("Markup không hợp lệ")
  const normalized = {
    vipDiscountBps: discounts.vipDiscountBps ?? 0,
    ctvDiscountBps: discounts.ctvDiscountBps ?? 0,
    agencyDiscountBps: discounts.agencyDiscountBps ?? 0,
  }
  assertTierDiscounts(normalized)
  const discount = tier === "VIP" ? normalized.vipDiscountBps
    : tier === "CTV" ? normalized.ctvDiscountBps
    : tier === "AGENCY" ? normalized.agencyDiscountBps : 0
  return Math.max(0, markupBps - discount)
}

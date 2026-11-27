import { MarketPromotionRequest } from "@/features/marketplace/promotion-models"
/** Subscribed benefits continue until the paid term ends, even when Admin stops new subscriptions. */
export async function hasPremiumSeller(storeId: unknown, now = new Date()) {
  return !!(await MarketPromotionRequest.exists({storeId,type:"SELLER_PREMIUM",status:"ACTIVE",
    startsAt:{$lte:now},endsAt:{$gt:now}}))
}

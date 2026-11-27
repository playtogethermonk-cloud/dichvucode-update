export function promotionPrice(days, dayRate) {
  if(!Number.isSafeInteger(days)||days<1||days>30||!Number.isSafeInteger(dayRate)||dayRate<1000||dayRate>10000000)
    throw new Error("INVALID_PROMOTION_PRICE")
  const amount=days*dayRate
  if(!Number.isSafeInteger(amount)||amount>300000000)throw new Error("INVALID_PROMOTION_PRICE")
  return amount
}
export function isLivePromotion(p, now=Date.now()) {
  return p?.status==="ACTIVE" && Number.isFinite(new Date(p.startsAt).getTime()) &&
    Number.isFinite(new Date(p.endsAt).getTime()) && new Date(p.startsAt).getTime() <= now && now < new Date(p.endsAt).getTime()
}

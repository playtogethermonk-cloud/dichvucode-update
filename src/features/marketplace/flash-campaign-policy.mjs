/** Explicit campaign purchases, never a silent catalog price override. */
export function planFlashPurchase(campaign, regularUnitPrice, quantity, now = Date.now()) {
  if(!campaign || campaign.status!=="ACTIVE" ||
      !Number.isFinite(new Date(campaign.startsAt).getTime()) || !Number.isFinite(new Date(campaign.endsAt).getTime()) ||
      !(new Date(campaign.startsAt).getTime() <= now && now < new Date(campaign.endsAt).getTime()) ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10 ||
      !Number.isSafeInteger(regularUnitPrice) || regularUnitPrice<1000 ||
      !Number.isSafeInteger(campaign.campaignPrice) || campaign.campaignPrice<1000 || campaign.campaignPrice>=regularUnitPrice ||
      !Number.isSafeInteger(campaign.limitUnits) || campaign.limitUnits<1 ||
      !Number.isSafeInteger(campaign.usedUnits) || campaign.usedUnits<0 ||
      !Number.isSafeInteger(campaign.perBuyerLimit) || campaign.perBuyerLimit<1 ||
      !Number.isSafeInteger(campaign.maxBudget) || campaign.maxBudget<1 ||
      !Number.isSafeInteger(campaign.usedBudget) || campaign.usedBudget<0) throw new Error("FLASH_CAMPAIGN_NOT_ELIGIBLE")
  const discount=(regularUnitPrice-campaign.campaignPrice)*quantity
  if(!Number.isSafeInteger(discount)||discount<=0||discount>campaign.maxBudget-campaign.usedBudget||
    campaign.usedUnits+quantity>campaign.limitUnits || quantity>campaign.perBuyerLimit)
    throw new Error("FLASH_CAMPAIGN_QUOTA_EXCEEDED")
  return {unitPrice:campaign.campaignPrice,discount,total:campaign.campaignPrice*quantity}
}

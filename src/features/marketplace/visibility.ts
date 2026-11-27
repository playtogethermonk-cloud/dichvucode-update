/** Runtime feature switches for Marketplace. These are stored in MongoDB, not .env.
 * Existing paid orders, refunds, disputes and settlement MUST remain accessible
 * and processable after a selling channel is switched off.
 */
import type mongoose from "mongoose"
import { MarketSettings } from "@/features/marketplace/finance-models"

export const MARKETPLACE_FLAGS_DEFAULT = {
  marketplaceEnabled: true,
  officialSalesEnabled: true,
  sellerDiscoveryEnabled: true,
  sellerSalesEnabled: true,
  sellerRegistrationEnabled: true,
  adminApiPurchasesEnabled: true,
  showPurchaseHistoryMenu: true,
} as const

export type MarketplaceFlag = keyof typeof MARKETPLACE_FLAGS_DEFAULT
export type MarketplaceFlags = { [K in MarketplaceFlag]: boolean }

export async function getMarketplaceFlags(session?: mongoose.ClientSession): Promise<MarketplaceFlags> {
  const q = MarketSettings.findOne({ key: "global" })
  if (session) q.session(session)
  const settings = await q.lean()
  return Object.fromEntries(Object.entries(MARKETPLACE_FLAGS_DEFAULT).map(([name, fallback]) => [
    name, typeof settings?.[name as MarketplaceFlag] === "boolean" ? settings[name as MarketplaceFlag] : fallback,
  ])) as MarketplaceFlags
}

export function canBrowseOfficial(flags: MarketplaceFlags) {
  return flags.marketplaceEnabled && flags.officialSalesEnabled
}
export function canBrowseSellers(flags: MarketplaceFlags) {
  return flags.marketplaceEnabled && flags.sellerDiscoveryEnabled
}
export function canBuyFromStore(flags: MarketplaceFlags, type: "SELLER" | "SYSTEM", mode?: string) {
  if (!flags.marketplaceEnabled) return false
  if (type === "SYSTEM") return flags.officialSalesEnabled && (mode !== "SUPPLIER_API" || flags.adminApiPurchasesEnabled)
  return flags.sellerSalesEnabled
}
export function canApplySeller(flags: MarketplaceFlags) {
  return flags.marketplaceEnabled && flags.sellerRegistrationEnabled
}

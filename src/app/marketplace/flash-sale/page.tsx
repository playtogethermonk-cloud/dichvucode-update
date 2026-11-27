import { OfficialFlashCampaigns } from "@/components/marketplace/official-flash-campaigns"
import { MarketplaceCatalog } from "@/components/marketplace/public-market"
import { getPageSeo } from "@/lib/seo-config"
export const generateMetadata = async () => ({ ...await getPageSeo("marketplace"), title: "Ưu đãi đang diễn ra | VNHost" })
/** No fake timers, discounts, products or sold-out counts. */
export default function FlashSalePage() { return <div className="space-y-8"><OfficialFlashCampaigns /><MarketplaceCatalog scope="OFFICIAL" flashOnly /><MarketplaceCatalog scope="SELLER" flashOnly /></div> }

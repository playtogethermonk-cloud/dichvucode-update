import { MarketplaceCatalog } from "@/components/marketplace/public-market"
import { getPageSeo } from "@/lib/seo-config"

export const generateMetadata = () => getPageSeo("marketplace")

export default function MarketplacePage() {
  return <MarketplaceCatalog persistFilters/>
}

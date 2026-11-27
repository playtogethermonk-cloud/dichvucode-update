import type { Metadata } from "next"
import { connectDB } from "@/lib/db"
import { MarketStore } from "@/features/marketplace/models"
import { getMarketplaceEntitySeo } from "@/lib/marketplace-seo"
import { getMarketplaceFlags } from "@/features/marketplace/visibility"

type Props = { children: React.ReactNode; params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  try {
    await connectDB()
    const shop = await MarketStore.findOne({ slug, status: "ACTIVE" })
      .select("name category ownerType").lean()
    if (!shop) return { title: "Gian hàng không tồn tại", robots: { index: false, follow: false } }
    const flags = await getMarketplaceFlags()
    if (!flags.marketplaceEnabled || (shop.ownerType === "SYSTEM" ? !flags.officialSalesEnabled : !flags.sellerDiscoveryEnabled))
      return { title: "Gian hàng tạm ngừng", robots: { index: false, follow: false } }
    return await getMarketplaceEntitySeo(
      "marketplace-store",
      { name: shop.name, category: shop.category },
      `/shop/${encodeURIComponent(slug)}`,
    )
  } catch {
    return { title: "Gian hàng MMO", robots: { index: false, follow: false } }
  }
}

export default function MarketStoreLayout({ children }: Props) { return children }

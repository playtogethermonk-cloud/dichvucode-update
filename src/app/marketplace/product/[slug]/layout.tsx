import type { Metadata } from "next"
import { connectDB } from "@/lib/db"
import { MarketProduct, MarketStore } from "@/features/marketplace/models"
import { getMarketplaceEntitySeo } from "@/lib/marketplace-seo"
import { getMarketplaceFlags } from "@/features/marketplace/visibility"

type Props = { children: React.ReactNode; params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  try {
    await connectDB()
    const product = await MarketProduct.findOne({ slug, status: "ACTIVE" })
      .select("name description category storeId").lean()
    if (!product) return { title: "Sản phẩm không tồn tại", robots: { index: false, follow: false } }
    const shop = await MarketStore.findOne({ _id: product.storeId, status: "ACTIVE" })
      .select("name ownerType").lean()
    if (!shop) return { title: "Sản phẩm không tồn tại", robots: { index: false, follow: false } }
    const flags = await getMarketplaceFlags()
    if (!flags.marketplaceEnabled || (shop.ownerType === "SYSTEM" ? !flags.officialSalesEnabled : !flags.sellerDiscoveryEnabled))
      return { title: "Sản phẩm tạm ngừng", robots: { index: false, follow: false } }
    return await getMarketplaceEntitySeo(
      "marketplace-product",
      { name: product.name, shop: shop.name, category: product.category },
      `/marketplace/product/${encodeURIComponent(slug)}`,
    )
  } catch {
    // Không index nội dung không xác minh được khi database tạm lỗi.
    return { title: "Sản phẩm MMO", robots: { index: false, follow: false } }
  }
}

export default function MarketProductLayout({ children }: Props) { return children }

import Link from "next/link"
import { MarketplaceCatalog } from "@/components/marketplace/public-market"
export default function SellerProductsPage() {
  return <div className="space-y-5"><nav aria-label="Đường dẫn" className="text-xs text-muted-foreground"><Link href="/shops" className="hover:text-primary">Gian hàng</Link> / Sản phẩm Seller</nav><MarketplaceCatalog scope="SELLER" persistFilters /></div>
}

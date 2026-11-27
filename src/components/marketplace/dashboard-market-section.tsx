"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ArrowRight, Package, Store, ReceiptText } from "lucide-react"
/** Secondary panel only. Never replaces VNHost's original dashboard stats, services or charts. */
export function DashboardMarketplaceSection() {
  const trpc = useTRPC()
  const { data: flags } = useQuery(trpc.marketplaceConfig.public.queryOptions())
  const { data: orders } = useQuery(trpc.marketplace.myOrders.queryOptions())
  const { data: seller } = useQuery(trpc.marketplaceSeller.myApplication.queryOptions())
  const sellerLink = seller?.store?.status === "ACTIVE" ? "/seller/dashboard" : seller?.application ? "/seller/application" : "/seller/register"
  const sellerTitle = seller?.store?.status === "ACTIVE" ? "Quản lý gian hàng" : seller?.application ? "Theo dõi hồ sơ Seller" : "Trở thành người bán"
  const canSeller = !!(seller?.store || seller?.application || (flags?.marketplaceEnabled && flags.sellerRegistrationEnabled))
  const showMarket = !!(flags?.marketplaceEnabled && (flags.officialSalesEnabled || flags.sellerDiscoveryEnabled))
  if (!showMarket && !orders?.length && !canSeller)
    return null
  return <section aria-labelledby="dashboard-market-heading" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="dashboard-market-heading" className="text-lg font-bold">Tài nguyên MMO</h2>
        <p className="text-sm text-muted-foreground">Dịch vụ bổ sung trong hệ sinh thái VNHost.</p>
      </div>
      <Link href="/customer/orders" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">Lịch sử mua <ArrowRight size={15} />
      </Link>
    </div>
    {showMarket && <div className="grid gap-3 sm:grid-cols-2">
      {flags?.officialSalesEnabled && <Link href="/marketplace" className="flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40">
        <div className="rounded-lg bg-primary/10 p-2 text-primary">
          <Package size={20} />
        </div>
        <div>
          <h3 className="font-semibold">Mua tài nguyên</h3>
          <p className="text-xs text-muted-foreground">Sản phẩm chính thức VNHost</p>
        </div>
        <ArrowRight className="ml-auto size-4 text-muted-foreground" />
      </Link>}
      {flags?.sellerDiscoveryEnabled && <Link href="/shops" className="flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40">
        <div className="rounded-lg bg-primary/10 p-2 text-primary">
          <Store size={20} />
        </div>
        <div>
          <h3 className="font-semibold">Khám phá gian hàng</h3>
          <p className="text-xs text-muted-foreground">Sản phẩm từ các Seller</p>
        </div>
        <ArrowRight className="ml-auto size-4 text-muted-foreground" />
      </Link>}
    </div>}
    {orders && orders.length > 0 && <Card>
      <CardContent className="space-y-3 p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <ReceiptText size={17} /> Đơn MMO gần đây</h3>{orders.slice(0,
            3).map(o => <Link href={`/customer/orders/${o.id}`} key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-accent">
              <span className="font-medium">{o.productName}</span>
              <span className="text-xs text-muted-foreground">{o.status}</span>
            </Link>)}</CardContent>
    </Card>}
    {canSeller && <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <Store size={20} className="shrink-0 text-primary" />
          <div>
            <h3 className="text-sm font-semibold">{sellerTitle}</h3>
            <p className="text-xs text-muted-foreground">{seller?.store?.status === "ACTIVE" ? "Theo dõi đơn, kho và doanh thu." : seller?.application ? "Xem trạng thái xét duyệt hồ sơ." : "Nộp hồ sơ, chờ Admin phê duyệt trước khi bán."}</p>
          </div>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href={sellerLink}>Mở <ArrowRight size={14} />
          </Link>
        </Button>
      </CardContent>
    </Card>}
  </section>
}

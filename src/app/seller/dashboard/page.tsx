"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Package, ReceiptText, Wallet, Clock3, ExternalLink, ShieldCheck, AlertCircle, ArrowRight } from "lucide-react"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function SellerDashboard() {
  const trpc = useTRPC()
  const { data: store, isLoading, error } = useQuery(trpc.marketplaceSellerProducts.myStore.queryOptions())
  const { data: products } = useQuery({ ...trpc.marketplaceSellerProducts.myProducts.queryOptions(), enabled: !!store })
  const { data: orders } = useQuery({ ...trpc.marketplaceSellerProducts.myOrders.queryOptions(), enabled: !!store })
  if (isLoading)
    return <div className="space-y-3" aria-label="Đang tải Seller Center">
      <div className="h-12 animate-pulse rounded-md bg-muted" />
      <div className="h-36 animate-pulse rounded-lg bg-muted" />
    </div>
  if (error)
    return <p role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">Không tải được thông tin gian hàng: {error.message}</p>
  if (!store)
    return <Card>
      <CardContent className="space-y-4 p-6">
        <MarketHeading title="Trung tâm gian hàng" subtitle="Chỉ tài khoản được Admin phê duyệt mới có thể kinh doanh." />
        <Button asChild>
          <Link href="/seller/register">Trở thành người bán</Link>
        </Button>
      </CardContent>
    </Card>
  if (store.status !== "ACTIVE")
    return <Card>
      <CardContent className="space-y-4 p-6">
        <MarketHeading title="Gian hàng tạm ngừng" subtitle="Bạn vẫn có thể theo dõi hồ sơ và liên hệ hỗ trợ để được giải quyết." />
        <Button asChild variant="outline">
          <Link href="/seller/application">Xem hồ sơ</Link>
        </Button>
      </CardContent>
    </Card>
  const waiting = (orders || []).filter(o => o.status === "AWAITING_SELLER")
  const unsettled = (orders || []).filter(o => ["DELIVERED", "DISPUTED", "RECONCILING"].includes(o.status))
  const deliveredValue = (orders || []).filter(o => ["DELIVERED", "COMPLETED"].includes(o.status)).reduce((sum, o) => sum + o.total, 0)
  const stats = [{ label: "Đơn chờ giao", value: waiting.length.toLocaleString("vi-VN"), Icon: Clock3 },
  { label: "Đơn cần theo dõi", value: unsettled.length.toLocaleString("vi-VN"), Icon: AlertCircle },
  { label: "Sản phẩm trong danh sách", value: (products?.length ?? 0).toLocaleString("vi-VN"), Icon: Package },
  { label: "Giá trị đơn đã giao (chưa phải tiền rút)", value: money(deliveredValue), Icon: Wallet }]
  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <MarketHeading title={store.name} subtitle="Việc cần xử lý hôm nay và các công cụ quản lý gian hàng VNHost." />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/seller/storefront">Thiết lập trang shop</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/shop/${store.slug}`}>
            <ExternalLink className="size-4" /> Xem gian hàng</Link>
        </Button>
      </div>
    </div>
    <Card className="border-primary/30">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Đơn hàng cần xử lý</CardTitle>
          <Badge variant={waiting.length ? "default" : "secondary"}>{waiting.length} đơn chờ giao</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!orders ? <p className="text-sm text-muted-foreground">Đang tải đơn hàng...</p> : waiting.length === 0 ? <p className="text-sm text-muted-foreground">Hiện không có đơn chờ giao thủ công.</p> :
          <ul className="divide-y divide-border">{waiting.slice(0, 5).map(o => <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{o.productName}</p>
              <p className="text-xs text-muted-foreground">{o.quantity} tài nguyên · {money(o.total)}</p>
            </div>
            <Link className="inline-flex items-center gap-1 font-medium text-primary hover:underline" href="/seller/orders">Xử lý <ArrowRight className="size-3" />
            </Link>
          </li>)}</ul>}
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href="/seller/orders">
              <ReceiptText className="size-4" /> Đến đơn hàng</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/seller/warranty">
              <ShieldCheck className="size-4" /> Bảo hành</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
    <section aria-label="Chỉ số gian hàng" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map(s => <Card key={s.label}>
        <CardContent className="p-4">
          <s.Icon className="mb-3 size-5 text-primary" />
          <p className="break-words text-xl font-bold tabular-nums">{s.value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{s.label}</p>
        </CardContent>
      </Card>)}
    </section>
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quản lý sản phẩm</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Đăng sản phẩm, kiểm tra tồn kho, nhập tài nguyên và quản lý phiên bản, combo.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild>
              <Link href="/seller/products">Sản phẩm</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/seller/inventory">Kho</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tài chính và hỗ trợ</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Theo dõi doanh thu, tiền giữ, bảo hành và hồ sơ rút tiền. Rút tiền chỉ được Admin duyệt và chuyển thủ công.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild>
              <Link href="/seller/finance">Tài chính</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/seller/risk">Hồ sơ hỗ trợ</Link>
              <Link href="/seller/trust" className="ml-3 text-primary underline">Điểm uy tín</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
    <p className="text-xs leading-6 text-muted-foreground">Chỉ số trên sử dụng dữ liệu đơn được tải về, không phải số dư rút tiền hay doanh thu đã đối soát. Seller không được sử dụng API ShopClone7; sản phẩm có thể giao từ kho hoặc thủ công.</p>
  </div>
}

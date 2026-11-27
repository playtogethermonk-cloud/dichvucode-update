"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ADMIN_MARKET_GROUPS } from "@/components/marketplace/admin-market-nav"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function MarketplaceAdminOverview() {
  const trpc = useTRPC()
  const { data, isLoading, error } = useQuery(trpc.marketplaceAnalytics.adminOverview.queryOptions({ days: 30 }))
  return <div className="space-y-6 p-3 sm:p-5">
    <div>
      <h1 className="text-2xl font-bold">Tổng quan Marketplace</h1>
      <p className="mt-1 text-sm text-muted-foreground">Điều hành kênh VNHost Official và các gian hàng Seller trong Admin Panel VNHost.</p>
    </div>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">Không tải được chỉ số Marketplace: {error.message}</p>}
    {isLoading ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Đang tải số liệu">{[0, 1, 2, 3].map(i => <div key={i} className="h-28 animate-pulse rounded-lg bg-muted" />)}</div> :
      data && <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Số liệu 30 ngày">
        {[
          { name: "Đơn đã đặt", value: data.totals.placed.toLocaleString("vi-VN") },
          { name: "Đơn hoàn tất", value: data.totals.completed.toLocaleString("vi-VN") },
          { name: "Đơn hoàn tiền", value: data.totals.refunded.toLocaleString("vi-VN") },
          { name: "Tổng giá trị đơn (không phải tiền quyết toán)", value: money(data.totals.orderValue) },
        ].map(s => <Card key={s.name}>
          <CardContent className="p-4">
            <p className="text-xl font-bold tabular-nums sm:text-2xl">{s.value}</p>
            <p className="mt-2 text-xs text-muted-foreground">{s.name}</p>
          </CardContent>
        </Card>)}
      </section>}
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{ADMIN_MARKET_GROUPS.filter(g => g.title !== "Tổng quan").map(g => <Card key={g.title}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <g.Icon className="size-5 text-primary" />{g.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{g.links.map(l => <Link key={l.href} href={l.href} className="block rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">{l.label}</Link>)}<Button asChild size="sm" variant="outline" className="mt-2">
        <Link href={g.href}>Mở khu vực</Link>
      </Button>
      </CardContent>
    </Card>)}</div>
    <p className="text-xs leading-6 text-muted-foreground">Số liệu được tổng hợp từ đơn thật trong 30 ngày, không phải số dư ngân hàng. Rút tiền Seller và phê duyệt dịch vụ quảng bá vẫn phải được Admin kiểm tra thủ công.</p>
  </div>
}

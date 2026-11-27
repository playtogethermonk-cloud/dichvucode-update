"use client"
import { useMemo, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ReceiptText, ChevronRight, Search, Inbox } from "lucide-react"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
const labels: Record<string, string> = {
  AWAITING_SELLER: "Chờ Seller giao", PROCESSING: "Đang xử lý", CANCELLING: "Đang xử lý hủy",
  RECONCILING: "Đang đối soát", DELIVERED: "Đã giao", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy", DISPUTED: "Khiếu nại", REFUNDED: "Đã hoàn tiền"
}
export default function MyMarketOrdersPage() {
  const trpc = useTRPC()
  const { data, isLoading, error, refetch, isFetching } = useQuery(trpc.marketplace.myOrders.queryOptions())
  const [scope, setScope] = useState<"ALL" | "OFFICIAL" | "SELLER">("ALL")
  const [status, setStatus] = useState("ALL")
  const [search, setSearch] = useState("")
  const displayed = useMemo(() => data?.filter(o => (scope === "ALL" || o.storeType === scope) &&
    (status === "ALL" || o.status === status) &&
    (!search.trim() || `${o.productName} ${o.id} ${o.storeName}`.toLocaleLowerCase("vi-VN").includes(search.trim().toLocaleLowerCase("vi-VN")))) ?? [], [data, scope, status, search])
  return <MarketAppFrame>
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <MarketHeading title="Lịch sử mua" subtitle="Theo dõi đơn từ VNHost và các Seller. Đơn cũ vẫn được truy cập khi kênh bán tạm ngừng." />
        <Button size="sm" variant="outline" onClick={() => void refetch()} disabled={isFetching}>Làm mới</Button>
      </div>
      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[1fr_auto_auto]">
        <label className="flex items-center gap-2 rounded-md border bg-background px-3">
          <Search className="size-4 text-muted-foreground" />
          <input aria-label="Tìm đơn hàng" placeholder="Tìm mã đơn, sản phẩm hoặc gian hàng" value={search} onChange={e => setSearch(e.target.value)} className="min-w-0 w-full py-2.5 text-sm outline-none" />
        </label>
        <select aria-label="Lọc nguồn mua" value={scope} onChange={e => setScope(e.target.value as typeof scope)} className="min-h-10 rounded-md border bg-background px-3 text-sm">
          <option value="ALL">Tất cả nơi bán</option>
          <option value="OFFICIAL">VNHost Official</option>
          <option value="SELLER">Gian hàng Seller</option>
        </select>
        <select aria-label="Lọc trạng thái đơn" value={status} onChange={e => setStatus(e.target.value)} className="min-h-10 rounded-md border bg-background px-3 text-sm">
          <option value="ALL">Mọi trạng thái</option>{Object.entries(labels).map(([v, n]) => <option value={v} key={v}>{n}</option>)}</select>
      </div>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">Không tải được lịch sử mua: {error.message}</p>}
      {isLoading ? <div aria-label="Đang tải lịch sử mua" className="space-y-2">{[0, 1, 2].map(i => <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />)}</div> :
        !displayed.length ? <Card>
          <CardContent className="flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
            <Inbox className="size-9 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{data?.length ? "Không có đơn hàng phù hợp bộ lọc." : "Bạn chưa có đơn hàng MMO."}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/marketplace">Mua tài nguyên</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/shops">Khám phá gian hàng</Link>
              </Button>
            </div>
          </CardContent>
        </Card> :
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">{displayed.length} đơn trong danh sách đã tải (tối đa 100 đơn gần nhất)</p>{displayed.map(o => <Link key={o.id} href={`/customer/orders/${o.id}`} className="group block rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <ReceiptText className="size-4 shrink-0 text-primary" />
                    <span className="text-sm font-semibold group-hover:text-primary">{o.productName}</span>
                    <Badge variant="outline">{o.storeType === "OFFICIAL" ? "VNHost Official" : o.storeType === "SELLER" ? "Seller" : "Đơn cũ"}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{o.storeName} · {o.quantity} tài nguyên · {new Date(o.createdAt).toLocaleString("vi-VN")}</p>
                  <p className="break-all text-xs text-muted-foreground">Mã: {o.id}</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{money(o.total)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{labels[o.status] || o.status}</p>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </div>
              </div>
            </Link>)}</div>}
    </div>
  </MarketAppFrame>
}

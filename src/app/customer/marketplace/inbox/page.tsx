"use client"
import Link from "next/link"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketAppFrame } from "@/components/marketplace/market-app-frame"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
export default function UnifiedMarketInbox() {
  const trpc = useTRPC()
  const [search, setSearch] = useState("")
  const [kind, setKind] = useState<"ALL" | "STORE" | "ORDER">("ALL")
  const { data, isLoading, error, refetch } = useQuery({ ...trpc.marketplaceInbox.overview.queryOptions({ limit: 50 }), refetchInterval: 25000 })
  const items = (data?.items || []).filter(x => (kind === "ALL" || x.kind === kind) && (`${x.title} ${x.description}`.toLowerCase().includes(search.toLowerCase())))
  return <MarketAppFrame>
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Trung tâm tin nhắn</h1>
          <p className="text-sm text-muted-foreground">Hội thoại hỏi shop và tin nhắn đơn hàng tại một nơi. Không đăng tải video trực tiếp.</p>
        </div>
        <Button variant="outline" onClick={() => refetch()}>Làm mới</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-sm" placeholder="Tìm theo gian hàng, đơn hàng..." value={search} onChange={e => setSearch(e.target.value)} />{(["ALL", "STORE", "ORDER"] as const).map(k => <Button key={k} size="sm" variant={kind === k ? "default" : "outline"} onClick={() => setKind(k)}>{k === "ALL" ? "Tất cả" : k === "STORE" ? "Hỏi shop" : "Đơn hàng"}</Button>)}</div>{error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}{isLoading ? <div className="h-40 animate-pulse rounded-xl bg-muted" /> : items.length ? <div className="space-y-2">{items.map(item => <Link key={`${item.kind}-${item.id}`} href={item.href} className="block rounded-lg border bg-card p-4 transition-colors hover:bg-accent/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{item.title}</p>
            <span className="text-xs text-muted-foreground">{item.kind === "STORE" ? "Hỏi gian hàng" : "Đơn hàng"} · {new Date(item.lastAt).toLocaleString("vi-VN")}</span>
          </div>
          <p className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground">{item.mine ? "Bạn: " : ""}{item.description}</p>
        </Link>)}</div> : <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">Chưa có hội thoại phù hợp.</CardContent>
        </Card>}<p className="text-xs text-muted-foreground">Tin nhắn được lấy trực tiếp từ dữ liệu thật của tài khoản. Xem chi tiết từng hội thoại để gửi trả lời hoặc tải ảnh hợp lệ.</p>
    </div>
  </MarketAppFrame>
}

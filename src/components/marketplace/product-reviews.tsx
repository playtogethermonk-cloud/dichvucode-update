"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
export function MarketProductReviews({ productId }: {
  productId: string
}) {
  const trpc = useTRPC(), { data, isLoading, error } = useQuery(trpc.marketplaceStorefront.productReviews.queryOptions({ productId }))
  return <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
    <h2 className="text-lg font-bold">Đánh giá sản phẩm từ đơn đã xác minh</h2>{isLoading ? <div className="h-16 animate-pulse rounded-md bg-muted" /> : error ? <p className="text-sm text-destructive">Chưa tải được đánh giá.</p> : !data?.count ? <p className="text-sm text-muted-foreground">Chưa có đánh giá sản phẩm.</p> : <>
      <p className="text-sm font-medium">{data.average?.toFixed(1)}/5 ★ · {data.count} đánh giá</p>
      <div className="grid gap-3 sm:grid-cols-2">{data.items.map(r => <article key={r.id} className="min-w-0 space-y-2 rounded-lg border p-3 text-sm">
        <div className="group relative flex items-center gap-2">
          <Avatar className="size-8">
            <AvatarImage src={r.buyer?.avatar || undefined} />
            <AvatarFallback>{r.buyer?.name?.slice(0,
              1) || "K"}</AvatarFallback>
          </Avatar>{r.buyer ? <>
            <Link href={`/u/${r.buyer.username}`} className="font-medium text-primary hover:underline">{r.buyer.name}</Link>
            <div className="pointer-events-none absolute left-0 top-full z-20 hidden w-60 overflow-hidden rounded-md border bg-card shadow-lg group-hover:block group-focus-within:block">
              <div className="h-16 bg-muted">{r.buyer.coverUrl && <img src={r.buyer.coverUrl} alt="" className="h-full w-full object-cover" />}</div>
              <p className="p-3 font-medium">{r.buyer.name} · @{r.buyer.username}</p>
            </div></> : <span>Người mua ẩn danh</span>}</div>
        <p className="font-semibold">{r.stars} ★</p>
        <p className="whitespace-pre-wrap break-words text-muted-foreground">{r.comment}</p>{r.reply && <p className="rounded-md bg-muted p-3 text-sm">Phản hồi Seller: {r.reply}</p>}</article>)}</div></>}</section>
}

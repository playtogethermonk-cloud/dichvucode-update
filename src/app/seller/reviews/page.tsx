"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
export default function SellerReviewsPage() {
  const trpc = useTRPC(), qc = useQueryClient(), [drafts, setDrafts] = useState<Record<string, string>>({}), [notice, setNotice] = useState("")
  const { data, isLoading, error } = useQuery(trpc.marketplaceStorefront.myReviews.queryOptions())
  const reply = useMutation(trpc.marketplaceStorefront.replyReview.mutationOptions({
    onSuccess: async () => { setNotice("Đã gửi phản hồi công khai."); await qc.invalidateQueries({ queryKey: trpc.marketplaceStorefront.myReviews.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  return <div className="space-y-5">
    <MarketHeading title="Đánh giá & phản hồi" subtitle="Chỉ phản hồi một lần cho đánh giá từ giao dịch xác minh. Không xóa hoặc thay đổi đánh giá của Buyer." />
    {notice && <p role="status" className="rounded-md border p-3 text-sm">{notice}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    {isLoading ? <div className="h-24 animate-pulse bg-muted" /> : !data?.length ? <Card>
      <CardContent className="p-6 text-sm text-muted-foreground">Shop chưa có đánh giá công khai.</CardContent>
    </Card> : data.map(x => <Card key={x.id}>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <strong>{x.stars} ★</strong>
          <span className="text-xs text-muted-foreground">{new Date(x.createdAt).toLocaleDateString("vi-VN")}</span>
        </div>
        <p className="whitespace-pre-wrap break-words text-sm">{x.comment}</p>{x.reply ? <p className="rounded-md bg-muted p-3 text-sm">
          <b>Phản hồi Seller:</b> {x.reply}</p> : <form className="space-y-2" onSubmit={e => {
            e.preventDefault()
            reply.mutate({
              reviewId: x.id,
              reply: drafts[x.id] || ""
            })
          }}>
          <textarea className="w-full rounded-lg border bg-background p-3 text-sm" minLength={10} maxLength={1200} rows={3} value={drafts[x.id] || ""} onChange={e => setDrafts(v => ({
            ...v,
            [x.id]: e.target.value
          }))} placeholder="Viết phản hồi lịch sự, không công khai thông tin riêng tư..." />
          <Button type="submit" size="sm" disabled={reply.isPending || (drafts[x.id] || "").trim().length < 10}>Đăng phản hồi</Button>
        </form>}</CardContent>
    </Card>)}
    <Button variant="outline" asChild>
      <Link href="/seller/storefront">Thiết lập gian hàng</Link>
    </Button>
  </div>
}

"use client"
import { useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
export default function AdminReviewFlags() {
  const trpc = useTRPC(), qc = useQueryClient(), [message, setMessage] = useState("")
  const { data, error } = useQuery(trpc.marketplaceStorefront.adminReviewFlags.queryOptions())
  const decide = useMutation(trpc.marketplaceStorefront.decideReviewFlag.mutationOptions({
    onSuccess: async () => { setMessage("Đã xử lý báo cáo đánh giá."); await qc.invalidateQueries({ queryKey: trpc.marketplaceStorefront.adminReviewFlags.queryKey() }) },
    onError: e => setMessage(e.message)
  }))
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Báo cáo đánh giá Marketplace</h1>
    <p className="text-sm text-muted-foreground">Admin kiểm tra lý do trước khi ẩn. Không có thao tác tự động phạt người mua hoặc Seller.</p>{message && <p role="status">{message}</p>}{error && <p role="alert" className="text-destructive">{error.message}</p>}{!data?.length ? <p className="text-sm text-muted-foreground">Không có báo cáo mở.</p> : data.map(f => <Card key={f.id}>
      <CardContent className="space-y-3 p-4">
        <p className="text-xs text-muted-foreground">Đánh giá: {f.reviewId}</p>
        <p className="whitespace-pre-wrap break-words text-sm">{f.reason}</p>
        <div className="flex gap-2">
          <Button disabled={decide.isPending} onClick={() => decide.mutate({
            id: f.id,
            hide: true
          })}>Ẩn đánh giá</Button>
          <Button disabled={decide.isPending} variant="outline" onClick={() => decide.mutate({
            id: f.id,
            hide: false
          })}>Bỏ báo cáo</Button>
        </div>
      </CardContent>
    </Card>)}</div>
}

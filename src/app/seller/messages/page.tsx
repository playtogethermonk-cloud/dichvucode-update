"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
export default function SellerStoreMessages() {
  const trpc = useTRPC(), qc = useQueryClient(), [buyerId, setBuyerId] = useState(""), [body, setBody] = useState(""), [notice, setNotice] = useState("")
  const { data, error } = useQuery({ ...trpc.marketplaceStorefront.sellerThreads.queryOptions(), refetchInterval: 15000 })
  const current = data?.find(x => x.buyerId === buyerId) || data?.[0]
  const send = useMutation(trpc.marketplaceStorefront.sellerReplyMessage.mutationOptions({
    onSuccess: async () => { setBody(""); setNotice("Đã gửi phản hồi."); await qc.invalidateQueries({ queryKey: trpc.marketplaceStorefront.sellerThreads.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  return <div className="space-y-5">
    <MarketHeading title="Tin nhắn gian hàng" subtitle="Trao đổi với Buyer trước khi đặt hàng. Tin nhắn theo đơn vẫn quản lý tại đơn hàng. Không upload video." />{notice && <p role="status" className="text-sm">{notice}</p>}{error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}{!data?.length ? <p className="text-sm text-muted-foreground">Chưa có tin nhắn tới gian hàng.</p> : <div className="grid gap-4 md:grid-cols-[230px_minmax(0,1fr)]">
      <aside className="space-y-2">{data.map(x => <Button key={x.buyerId} variant={current?.buyerId === x.buyerId ? "default" : "outline"} className="w-full justify-start" onClick={() => setBuyerId(x.buyerId)}>{x.label}</Button>)}</aside>
      <Card>
        <CardContent className="space-y-3 p-4">
          <h2 className="font-semibold">{data.find(x => x.buyerId === current?.buyerId)?.label}</h2>
          <div className="max-h-96 space-y-2 overflow-y-auto">{current?.messages.map((m,
            i) => <p key={i} className={`max-w-[90%] whitespace-pre-wrap break-words rounded-lg p-3 text-sm ${m.mine ? "ml-auto bg-primary/10" : "bg-muted"}`}>{m.body}</p>)}</div>
          <form onSubmit={e => {
            e.preventDefault()
            if (current)
              send.mutate({ buyerId: current.buyerId, body })
          }} className="space-y-2">
            <textarea className="w-full rounded-lg border bg-background p-3 text-sm" rows={3} minLength={2} maxLength={1500} value={body} onChange={e => setBody(e.target.value)} placeholder="Trả lời Buyer..." />
            <Button type="submit" disabled={send.isPending || body.trim().length < 2}>Gửi phản hồi</Button>
          </form>
        </CardContent>
      </Card>
    </div>}</div>
}

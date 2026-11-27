"use client"
import { Suspense } from "react"
import { MarketAppFrame } from "@/components/marketplace/market-app-frame"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
function BuyerStoreMessages() {
  const params = useSearchParams(), trpc = useTRPC(), qc = useQueryClient(), [selected, setSelected] = useState(""), [body,
    setBody] = useState(""), [notice, setNotice] = useState("")
  const { data: threads } = useQuery(trpc.marketplaceStorefront.buyerThreads.queryOptions())
  const storeId = selected || params.get("storeId") || threads?.[0]?.storeId || ""
  const { data, error } = useQuery({
    ...trpc.marketplaceStorefront.buyerThread.queryOptions({ storeId: storeId || "000000000000000000000000" }),
    enabled: !!storeId, refetchInterval: 15000
  })
  const send = useMutation(trpc.marketplaceStorefront.sendStoreMessage.mutationOptions({
    onSuccess: async () => { setBody(""); setNotice("Đã gửi tin nhắn đến gian hàng."); await qc.invalidateQueries({ queryKey: trpc.marketplaceStorefront.buyerThread.queryKey() }); await qc.invalidateQueries({ queryKey: trpc.marketplaceStorefront.buyerThreads.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  return <MarketAppFrame>
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Tin nhắn gian hàng</h1>
      <p className="text-sm text-muted-foreground">Chỉ trao đổi nội dung mua bán trên VNHost. Video có thể chia sẻ bằng liên kết Google Drive; không gửi video trực tiếp.</p>
      <div className="flex flex-wrap gap-2">{threads?.map(t => <Button key={t.storeId} variant={storeId === t.storeId ? "default" : "outline"} size="sm" onClick={() => setSelected(t.storeId)}>{t.storeName}</Button>)}</div>{notice && <p role="status" className="text-sm">{notice}</p>}{error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}{storeId ? <Card>
        <CardContent className="space-y-3 p-4">
          <div className="max-h-96 space-y-2 overflow-y-auto">{data?.messages.length ? data.messages.map((m,
            i) => <p key={i} className={`max-w-[90%] whitespace-pre-wrap break-words rounded-lg p-3 text-sm ${m.mine ? "ml-auto bg-primary/10" : "bg-muted"}`}>{m.body}</p>) : <p className="text-sm text-muted-foreground">Chưa có tin nhắn. Hãy gửi câu hỏi tới Seller.</p>}</div>
          <form className="space-y-2" onSubmit={e => { e.preventDefault(); send.mutate({ storeId, body }) }}>
            <textarea className="w-full rounded-lg border bg-background p-3 text-sm" rows={3} minLength={2} maxLength={1500} value={body} onChange={e => setBody(e.target.value)} placeholder="Nhắn tin cho Seller..." />
            <Button type="submit" disabled={send.isPending || body.trim().length < 2}>Gửi tin nhắn</Button>
          </form>
        </CardContent>
      </Card> : <p className="text-sm text-muted-foreground">Chọn gian hàng để nhắn tin hoặc <Link href="/shops" className="text-primary underline">khám phá gian hàng</Link>.</p>}</div>
  </MarketAppFrame>
}
export default function BuyerMessagesPage() {
  return <Suspense fallback={<div className="p-6 text-sm">Đang mở tin nhắn...</div>}>
    <BuyerStoreMessages />
  </Suspense>
}

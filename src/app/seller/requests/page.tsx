"use client"
import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
const money = (n: number) => n.toLocaleString("vi-VN") + "đ"
export default function SellerRequestQuotes() {
  const trpc = useTRPC(), [selected, setSelected] = useState<string | null>(null), [productId, setProductId] = useState(""), [amount,
    setAmount] = useState(""), [quoteQuantity, setQuoteQuantity] = useState("1"), [description, setDescription] = useState(""), [message,
      setMessage] = useState("")
  const { data: flags } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: requests, isLoading } = useQuery(trpc.marketplaceExtensions.buyerRequests.queryOptions())
  const [productSearch, setProductSearch] = useState("")
  const { data: products } = useQuery(trpc.marketplaceSellerProducts.searchActiveProducts.queryOptions({ search: productSearch, deliveryMode: "ALL" }))
  const quote = useMutation(trpc.marketplaceExtensions.quoteRequest.mutationOptions({
    onSuccess: () => { setMessage("Đã gửi báo giá. Buyer có thể chấp nhận và thanh toán báo giá qua checkout VNHost."); setSelected(null) },
    onError: e => setMessage(e.message)
  }))
  return <div className="space-y-5">
    <MarketHeading title="Nhu cầu tìm tài nguyên" subtitle="Gửi báo giá cho Buyer. Báo giá không tự thu tiền hoặc bỏ qua quy trình checkout của VNHost." />
    <Link href="/seller/dashboard" className="text-sm text-primary underline">← Trung tâm người bán</Link>{message && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{message}</p>}
    {!flags?.buyerRequests ? <Card>
      <CardContent className="p-6 text-sm text-muted-foreground">Trung tâm yêu cầu mua đang tắt trong Admin.</CardContent>
    </Card> : isLoading ? <p>Đang tải...</p> : !requests?.length ? <p className="rounded-lg border p-5 text-sm text-muted-foreground">Chưa có yêu cầu mua nào đang mở.</p> : <div className="space-y-3">{requests.map(r => <Card key={r.id}>
      <CardHeader>
        <CardTitle className="text-base">{r.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm">{r.category} · Ngân sách tối đa dự kiến: {money(r.budget)}</p>
        <p className="whitespace-pre-wrap text-sm text-muted-foreground">{r.description}</p>
        {selected === r.id ? <form onSubmit={e => {
          e.preventDefault()
          quote.mutate({
            requestId: r.id, productId, amount: Number(amount),
            quantity: Number(quoteQuantity), description
          })
        }} className="space-y-2">
          <label className="block text-sm">Tìm sản phẩm cho báo giá<input className="mt-1 w-full rounded-lg border bg-background p-2" maxLength={80} value={productSearch} onChange={e => setProductSearch(e.target.value)} placeholder="Tìm theo tên" />
          </label>
          <label className="block text-sm">Sản phẩm gian hàng dùng để giao báo giá<select required value={productId} onChange={e => setProductId(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2">
            <option value="">Chọn sản phẩm đang bán</option>{products?.filter(p => p.status === "ACTIVE").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </label>
          <input type="number" min={1} max={500} required className="w-full rounded-lg border bg-background p-2 text-sm" placeholder="Số lượng báo giá" value={quoteQuantity} onChange={e => setQuoteQuantity(e.target.value)} />
          <input type="number" min={1000} max={100000000} required className="w-full rounded-lg border bg-background p-2 text-sm" placeholder="Tổng giá đề xuất" value={amount} onChange={e => setAmount(e.target.value)} />
          <textarea required minLength={20} maxLength={1200} rows={3} placeholder="Mô tả sản phẩm, phương thức giao và điều kiện báo giá" className="w-full rounded-lg border bg-background p-2 text-sm" value={description} onChange={e => setDescription(e.target.value)} />
          <Button disabled={quote.isPending}>Gửi báo giá</Button>
        </form> : <Button variant="outline" size="sm" onClick={() => { setSelected(r.id); setMessage("") }}>Gửi báo giá</Button>}
      </CardContent>
    </Card>)}</div>}
  </div>
}

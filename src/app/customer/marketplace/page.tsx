"use client"
import Link from "next/link"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
const money = (n: number) => n.toLocaleString("vi-VN") + "đ"
export default function BuyerMarketplaceTools() {
  const trpc = useTRPC(), qc = useQueryClient(), router = useRouter()
  const quoteCheckoutKey = useRef<string | null>(null)
  const [title, setTitle] = useState(""), [category, setCategory] = useState(""), [description, setDescription] = useState(""), [budget,
    setBudget] = useState(""), [notice, setNotice] = useState("")
  const { data: features } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: favorites } = useQuery(trpc.marketplaceExtensions.favorites.queryOptions())
  const { data: follows } = useQuery(trpc.marketplaceExtensions.followedStores.queryOptions())
  const { data: searches } = useQuery(trpc.marketplaceExtensions.savedSearches.queryOptions())
  const { data: warranties } = useQuery(trpc.marketplaceExtensions.myWarranties.queryOptions())
  const { data: requests } = useQuery(trpc.marketplaceExtensions.myBuyerRequests.queryOptions())
  const [viewRequest, setViewRequest] = useState<string | null>(null)
  const { data: quotes } = useQuery({
    ...trpc.marketplaceExtensions.quotesForRequest.queryOptions({ requestId: viewRequest || "000000000000000000000000" }),
    enabled: !!viewRequest
  })
  const removeFav = useMutation(trpc.marketplaceExtensions.toggleFavorite.mutationOptions({
    onSuccess: () => qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.favorites.queryKey() }),
    onError: e => setNotice(e.message)
  }))
  const unfollow = useMutation(trpc.marketplaceExtensions.toggleFollow.mutationOptions({
    onSuccess: () => qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.followedStores.queryKey() }),
    onError: e => setNotice(e.message)
  }))
  const removeSearch = useMutation(trpc.marketplaceExtensions.removeSavedSearch.mutationOptions({
    onSuccess: () => qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.savedSearches.queryKey() }),
    onError: e => setNotice(e.message)
  }))
  const postRequest = useMutation(trpc.marketplaceExtensions.postBuyerRequest.mutationOptions({
    onSuccess: async () => { setTitle(""); setCategory(""); setDescription(""); setBudget(""); setNotice("Đã đăng yêu cầu tìm tài nguyên"); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.myBuyerRequests.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  const accept = useMutation(trpc.marketplaceExtensions.acceptQuote.mutationOptions({
    onSuccess: async () => {
      setNotice("Đã chọn báo giá. Bạn có thể thanh toán an toàn qua VNHost.")
      await Promise.all([qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.myBuyerRequests.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.quotesForRequest.queryKey({ requestId: viewRequest || "000000000000000000000000" }) })])
    },
    onError: e => setNotice(e.message)
  }))
  const quoteCheckout = useMutation({ ...trpc.marketplaceCart.checkout.mutationOptions(),  onSuccess: r => { quoteCheckoutKey.current = null; router.push(`/customer/orders?cart=${encodeURIComponent(r.groupId)}`) }, onError: e => setNotice(e.message)  })
  const reopen = useMutation({ ...trpc.marketplaceExtensions.reopenBuyerRequest.mutationOptions(),  onSuccess: async () => { quoteCheckoutKey.current = null; setNotice("Bạn có thể chọn báo giá khác."); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.myBuyerRequests.queryKey() }) }, onError: e => setNotice(e.message)  })
  const close = useMutation(trpc.marketplaceExtensions.closeBuyerRequest.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.myBuyerRequests.queryKey() }), onError: e => setNotice(e.message) }))
  return <MarketAppFrame>
    <div className="mx-auto max-w-5xl space-y-6">
      <MarketHeading title="Tiện ích mua tài nguyên" subtitle="Sản phẩm đã lưu, gian hàng theo dõi, tìm kiếm và bảo hành; tất cả dữ liệu lấy trực tiếp từ hệ thống VNHost." />
      {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sản phẩm yêu thích</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">{!favorites?.length ? <p className="text-sm text-muted-foreground">Chưa lưu sản phẩm nào.</p> : favorites.map(p => <div key={p.id} className="flex items-center justify-between gap-3 border-b py-2 text-sm">
            <Link href={`/marketplace/product/${p.slug}`} className="min-w-0 flex-1 break-words text-primary hover:underline">{p.name} · {money(p.price)}</Link>
            <Button variant="outline" size="sm" onClick={() => removeFav.mutate({ productId: p.id, enabled: false })}>Bỏ lưu</Button>
          </div>)}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Gian hàng đang theo dõi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">{!follows?.length ? <p className="text-sm text-muted-foreground">Bạn chưa theo dõi gian hàng nào.</p> : follows.map(s => <div key={s.id} className="flex items-center justify-between gap-3 border-b py-2 text-sm">
            <Link href={`/shop/${s.slug}`} className="min-w-0 flex-1 text-primary hover:underline">{s.name}</Link>
            <Button variant="outline" size="sm" onClick={() => unfollow.mutate({ storeId: s.id, enabled: false })}>Bỏ theo dõi</Button>
          </div>)}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tìm kiếm đã lưu</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">{!searches?.length ? <p className="text-sm text-muted-foreground">Chưa lưu tìm kiếm nào. Bạn có thể lưu từ trang Mua tài nguyên.</p> : searches.map(s => <div key={s.id} className="flex items-center justify-between gap-2 border-b py-2 text-sm">
            <Link className="min-w-0 flex-1 text-primary hover:underline" href={s.scope === "SELLER" ? "/shops" : "/marketplace"}>{s.phrase} · {s.category || "Tất cả danh mục"}</Link>
            <Button size="sm" variant="outline" onClick={() => removeSearch.mutate({ id: s.id })}>Xóa</Button>
          </div>)}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Phiếu bảo hành</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">{!warranties?.length ? <p className="text-sm text-muted-foreground">Chưa có yêu cầu bảo hành.</p> : warranties.map(w => <div key={w.id} className="border-b py-2 text-sm">
            <Link href={`/customer/orders/${w.orderId}`} className="break-all text-primary hover:underline">Đơn {w.orderId}</Link>
            <p className="text-xs text-muted-foreground">Trạng thái: {w.status} · {new Date(w.createdAt).toLocaleString("vi-VN")}</p>
          </div>)}</CardContent>
        </Card>
      </div>
      {features?.buyerRequests && <Card>
        <CardHeader>
          <CardTitle>Yêu cầu tìm tài nguyên</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs text-muted-foreground">Seller gửi báo giá gắn với sản phẩm đang bán. Khi bạn chọn và thanh toán, VNHost dùng giá đã báo trong giao dịch ví, không trừ tiền tại bước chấp nhận.</p>
          <form onSubmit={e => { e.preventDefault(); postRequest.mutate({ title, category, description, budget: Number(budget) }) }} className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Tên yêu cầu<input required minLength={5} maxLength={120} value={title} onChange={e => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
            </label>
            <label className="text-sm">Danh mục<input required minLength={2} maxLength={80} value={category} onChange={e => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
            </label>
            <label className="text-sm">Ngân sách tối đa (VNĐ)<input required type="number" min={1000} max={100000000} value={budget} onChange={e => setBudget(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
            </label>
            <label className="text-sm sm:col-span-2">Mô tả nhu cầu<textarea required minLength={30} maxLength={2000} rows={3} value={description} onChange={e => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
            </label>
            <Button type="submit" disabled={postRequest.isPending}>Đăng yêu cầu</Button>
          </form>
          {!requests?.length ? <p className="text-sm text-muted-foreground">Chưa có yêu cầu nào.</p> : requests.map(r => <div key={r.id} className="rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{r.title}</strong>
              <span>{r.status} · {money(r.budget)}</span>
            </div>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setViewRequest(r.id)}>Xem báo giá</Button>{r.status === "OPEN" && <Button size="sm" variant="outline" onClick={() => close.mutate({ id: r.id })}>Đóng yêu cầu</Button>}{r.status === "ACCEPTED" && <Button size="sm" variant="outline" disabled={reopen.isPending} onClick={() => {
                if (window.confirm("Bỏ báo giá đang chọn và mở lại yêu cầu?"))
                  reopen.mutate({ requestId: r.id })
              }}>Chọn báo giá khác</Button>}</div>{viewRequest === r.id && <div className="mt-3 space-y-2">{!quotes?.length ? <p className="text-muted-foreground">Chưa có báo giá.</p> : quotes.map(q => <div key={q.id} className="rounded-lg bg-muted p-2">
                <p>
                  <strong>{money(q.amount)}</strong> · Gian hàng {q.storeId} · {q.quantity} đơn vị</p>
                <p className="whitespace-pre-wrap">{q.description}</p>
                <div className="mt-2 flex flex-wrap gap-2">{r.status === "OPEN" && q.status === "OFFERED" && <Button size="sm" variant="outline" disabled={accept.isPending} onClick={() => {
                  if (window.confirm(`Chọn báo giá ${money(q.amount)}? Bạn chưa bị trừ tiền cho tới bước thanh toán.`))
                    accept.mutate({ requestId: r.id, quoteId: q.id })
                }}>Chấp nhận báo giá</Button>}{r.status === "ACCEPTED" && r.acceptedQuoteId === q.id && q.status === "ACCEPTED" && <Button size="sm" disabled={quoteCheckout.isPending} onClick={() => {
                  if (window.confirm(`Thanh toán ${money(q.amount)} qua ví VNHost cho ${q.quantity} đơn vị theo báo giá?`)) {
                    quoteCheckoutKey.current ||= crypto.randomUUID()
                    quoteCheckout.mutate({ idempotencyKey: quoteCheckoutKey.current, items: [{ productId: q.productId, quantity: q.quantity || 1 }], quoteId: q.id })
                  }
                }}>Thanh toán báo giá</Button>}{q.status === "PURCHASED" && <span className="text-xs text-muted-foreground">Đã mua qua VNHost</span>}</div>
              </div>)}</div>}</div>)}
        </CardContent>
      </Card>}
      <div className="flex flex-wrap gap-3 text-sm">
        <Link className="text-primary underline" href="/customer/marketplace/messages">Tin nhắn gian hàng</Link>
        <Link className="text-primary underline" href="/customer/marketplace/review-privacy">Quyền riêng tư đánh giá</Link>
        <Link className="text-primary underline" href="/customer/marketplace/v4">Mua sỉ, thương lượng và lịch định kỳ</Link>
        <Link className="text-primary underline" href="/marketplace">Mua tài nguyên VNHost</Link>
        <Link className="text-primary underline" href="/shops">Khám phá gian hàng</Link>
        <Link className="text-primary underline" href="/customer/orders">Lịch sử mua</Link>
      </div>
    </div>
  </MarketAppFrame>
}

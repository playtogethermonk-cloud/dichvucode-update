"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { ProductCard } from "@/components/marketplace/public-market"
import { MarketStoreBundles } from "@/components/marketplace/store-bundles"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Store, ChevronRight, Flag, Package, Heart, Copy, Share2, MessageCircle, ShieldCheck, Star, Clock3, Search } from "lucide-react"
const cash = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
const fmtDate = (d: Date | string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" }).format(new Date(d))
const supportDays = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"]
export default function StoreFrontPage() {
  const { slug } = useParams<{
    slug: string
  }>(), trpc = useTRPC(), qc = useQueryClient()
  const [tab, setTab] = useState<"products" | "reviews" | "about">("products")
  const [search, setSearch] = useState(""), [term, setTerm] = useState(""), [category, setCategory] = useState(""), [collectionId,
    setCollectionId] = useState("")
  const [delivery, setDelivery] = useState<"ALL" | "INSTANT_STOCK" | "MANUAL">("ALL")
  const [sort, setSort] = useState<"NEWEST" | "PRICE_ASC" | "PRICE_DESC" | "BEST_SELLING" | "TOP_RATED">("NEWEST")
  const [minPrice, setMinPrice] = useState(""), [maxPrice, setMaxPrice] = useState(""), [range, setRange] = useState({ minPrice: 0, maxPrice: 0 })
  const [inStock, setInStock] = useState(false), [warranty, setWarranty] = useState(false), [page, setPage] = useState(1)
  const [notice, setNotice] = useState(""), [reason, setReason] = useState(""), [flagged, setFlagged] = useState<string | null>(null)
  const { data: store, isLoading, error } = useQuery(trpc.marketplaceStorefront.publicProfile.queryOptions({ slug }))
  const { data: reputation } = useQuery({ ...trpc.marketplaceSafety.publicReputation.queryOptions({ slug }), enabled: !!store && store.sellerLevel !== "OFFICIAL" })
  const { data: products, isLoading: loadingProducts } = useQuery(trpc.marketplaceStorefront.products.queryOptions({
    slug, page,
    search: term, category, collectionId, delivery, sort, minPrice: range.minPrice, maxPrice: range.maxPrice, inStock, warranty
  }))
  const { data: reviews, isLoading: loadingReviews } = useQuery(trpc.marketplaceTrust.storeReviews.queryOptions({ slug }))
  const { data: vouchers } = useQuery(trpc.marketplaceStorefront.publicVouchers.queryOptions({ slug }))
  const { data: featured } = useQuery(trpc.marketplaceStorefront.featuredProducts.queryOptions({ slug }))
  const { data: flags } = useQuery(trpc.marketplaceConfig.public.queryOptions())
  const { data: communityConfig } = useQuery(trpc.communityPublic.config.queryOptions())
  const { data: features } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: followed } = useQuery({
    ...trpc.marketplaceStorefront.followState.queryOptions({ storeId: store?.id || "000000000000000000000000" }),
    enabled: !!store
  })
  const follow = useMutation(trpc.marketplaceExtensions.toggleFollow.mutationOptions({
    onSuccess: async () => { setNotice("Đã cập nhật theo dõi gian hàng."); await qc.invalidateQueries({ queryKey: trpc.marketplaceStorefront.followState.queryKey() }); await qc.invalidateQueries({ queryKey: trpc.marketplaceStorefront.publicProfile.queryKey({ slug }) }) },
    onError: e => setNotice(e.message)
  }))
  const report = useMutation(trpc.marketplaceTrust.report.mutationOptions({
    onSuccess: () => { setReason(""); setNotice("Báo cáo đã gửi để Admin xem xét.") },
    onError: e => setNotice(e.message)
  }))
  const flagReview = useMutation(trpc.marketplaceStorefront.flagReview.mutationOptions({
    onSuccess: () => { setFlagged(null); setReason(""); setNotice("Đã gửi báo cáo đánh giá.") },
    onError: e => setNotice(e.message)
  }))
  useEffect(() => {
    setTab("products")
    setSearch("")
    setTerm("")
    setCategory("")
    setCollectionId("")
    setPage(1)
    setDelivery("ALL")
    setSort("NEWEST")
    setRange({
      minPrice: 0,
      maxPrice: 0
    })
    setInStock(false)
    setWarranty(false)
    setNotice("")
    setFlagged(null)
  }, [slug])
  const resetPage = () => setPage(1)
  if (isLoading)
    return <div className="space-y-4" aria-label="Đang tải gian hàng">
      <div className="h-40 animate-pulse rounded-xl bg-muted sm:h-64" />
      <div className="h-32 animate-pulse rounded-xl bg-muted" />
    </div>
  if (error)
    return <p role="alert" className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">Không tải được trang shop: {error.message}</p>
  if (!store)
    return <Card>
      <CardContent className="space-y-3 p-6">
        <h1 className="font-bold">Không tìm thấy gian hàng công khai</h1>
        <Button variant="outline" asChild>
          <Link href="/shops">Khám phá gian hàng</Link>
        </Button>
      </CardContent>
    </Card>
  const stats = [{ title: "Sản phẩm", value: store.stats.productCount.toLocaleString("vi-VN") }, {
    title: "Đơn hoàn tất",
    value: store.stats.completed.toLocaleString("vi-VN")
  }, {
    title: "Người theo dõi",
    value: store.stats.followers.toLocaleString("vi-VN")
  }, {
    title: "Đánh giá",
    value: store.stats.reviewCount ? `${store.stats.averageRating?.toFixed(1)}/5 (${store.stats.reviewCount})` : "Chưa có"
  }, { title: "Giao thủ công TB", value: store.stats.manualDeliveryAverageMinutes === null ? "Chưa đủ dữ liệu" : `${store.stats.manualDeliveryAverageMinutes} phút` }]
  const pageCount = Math.ceil((products?.total || 0) / 24)
  return <div className="min-w-0 space-y-6">
    <nav className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" aria-label="Đường dẫn">
      <Link href="/shops" className="hover:text-primary">Khám phá gian hàng</Link>
      <ChevronRight className="size-3" />
      <span className="break-all text-foreground">{store.name}</span>
    </nav>
    {reputation && <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
      <ShieldCheck size={18} className="text-primary"/><strong>Uy tín giao dịch: {reputation.points} điểm</strong>
      <span className="text-muted-foreground">{reputation.tier === "ESTABLISHED" ? "Uy tín lâu dài" : reputation.tier === "WATCH" ? "Cần cải thiện" : reputation.tier === "CRITICAL" ? "Cần xem xét" : "Tiêu chuẩn"} · dữ liệu 180 ngày, không mua được bằng quảng cáo</span>
    </div>}
    <Card className="overflow-hidden">
      <div className="relative h-44 w-full overflow-hidden bg-muted sm:h-64 lg:h-72">
        {store.bannerUrl ? <img src={store.bannerUrl} alt={`Ảnh bìa ${store.name}`} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center">
          <Store className="size-14 text-muted-foreground/40" aria-hidden="true" />
        </div>}
      </div>
      <CardContent className="space-y-5 px-4 pb-5 pt-0 sm:px-6">
        <div className="-mt-9 flex flex-col gap-4 sm:-mt-10 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 items-end gap-4">
            <Avatar className="relative size-20 shrink-0 border-4 border-card bg-muted shadow-sm sm:size-24">
              <AvatarImage src={store.logoUrl || undefined} alt={store.name} />
              <AvatarFallback>
                <Store />
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-1 pb-1">
              <h1 className="break-words text-xl font-bold tracking-tight sm:text-2xl">{store.name}</h1>
              <p className="break-all text-xs text-muted-foreground">@{store.slug}</p>
              <div className="flex flex-wrap gap-1">
                <Badge variant="secondary">{store.sellerLevel === "OFFICIAL" ? "VNHost Official" : store.sellerLevel === "PREMIUM" ? "Seller Premium" : "Seller VNHost"}</Badge>{store.recentlyActive && <Badge variant="outline">Vừa hoạt động</Badge>}{!store.acceptingOrders && <Badge variant="outline">Tạm nghỉ bán</Badge>}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pb-1">
            {store.sellerLevel !== "OFFICIAL" && features?.follows && <Button size="sm" variant={followed?.following ? "secondary" : "default"} disabled={follow.isPending} onClick={() => follow.mutate({ storeId: store.id, enabled: !followed?.following })}>
              <Heart className="size-4" />{followed?.following ? "Đang theo dõi" : "Theo dõi"}</Button>}
            <Button size="sm" variant="outline" onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.href)
                setNotice("Đã sao chép liên kết gian hàng")
              }
              catch {
                setNotice("Không sao chép được liên kết")
              }
            }}>
              <Share2 className="size-4" /> Chia sẻ</Button>
            {store.sellerLevel !== "OFFICIAL" && <Button size="sm" variant="outline" asChild>
              <Link href={`/customer/marketplace/messages?storeId=${store.id}`}>
                <MessageCircle className="size-4" /> Nhắn tin</Link>
            </Button>}
          </div>
        </div>
        <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{store.description || "Gian hàng chưa cập nhật mô tả."}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{stats.map(x => <div key={x.title} className="min-w-0 rounded-lg border bg-background p-3">
          <p className="break-words text-xs text-muted-foreground">{x.title}</p>
          <p className="mt-1 break-words text-sm font-semibold tabular-nums sm:text-base">{x.value}</p>
        </div>)}</div>
        {store.announcement && <div className="rounded-lg border bg-muted/40 p-4">
          <h2 className="text-sm font-semibold">Thông báo từ shop</h2>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{store.announcement}</p>
        </div>}
      </CardContent>
    </Card>
    {communityConfig?.enabled && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4">
      <div>
        <h2 className="font-semibold">Thảo luận cộng đồng về gian hàng</h2>
        <p className="text-xs text-muted-foreground">Bài đăng thật từ VNHost Community; không thay thế đánh giá giao dịch đã xác minh.</p>
      </div>
      <Button variant="outline" asChild>
        <Link href={`/community?storeId=${store.id}`}>Xem thảo luận</Link>
      </Button>
    </div>}
    {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
    {flags && !flags.sellerSalesEnabled && <p className="rounded-lg border bg-muted p-4 text-sm">Kênh Seller đang tạm ngừng nhận đơn mới; đơn cũ vẫn được hỗ trợ.</p>}
    {!!vouchers?.length && <section className="space-y-3">
      <h2 className="text-lg font-semibold">Ưu đãi đang hiệu lực</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{vouchers.map(v => <Card key={v.code}>
        <CardContent className="space-y-2 p-4">
          <p className="font-bold text-primary">Giảm {v.percent}%</p>
          <p className="text-sm">Mã: <strong className="break-all">{v.code}</strong>
          </p>
          <p className="text-xs text-muted-foreground">Đơn tối thiểu {cash(v.minSubtotal)} · Hết hạn {fmtDate(v.endsAt)}</p>
          <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(v.code).then(() => setNotice(`Đã sao chép mã ${v.code}`)).catch(() => setNotice("Không sao chép được mã"))}>
            <Copy className="size-4" /> Sao chép mã</Button>
        </CardContent>
      </Card>)}</div>
    </section>}
    <div role="tablist" aria-label="Nội dung gian hàng" className="flex flex-wrap gap-2 border-b pb-3">
      {([["products", "Sản phẩm"], ["reviews", "Đánh giá"], ["about", "Chính sách & FAQ"]] as const).map(([key, label]) => <Button key={key} role="tab" aria-selected={tab === key} variant={tab === key ? "default" : "outline"} onClick={() => setTab(key)}>{label}</Button>)}
    </div>
    {tab === "products" && <section role="tabpanel" aria-label="Sản phẩm gian hàng" className="space-y-4">
      {!!featured?.length && page === 1 && !term && !category && <div className="space-y-3">
        <h2 className="text-lg font-semibold">Sản phẩm shop ghim</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{featured?.map(p => <ProductCard key={p.id} p={p} />)}</div>
      </div>}
      {!!store.collections?.length && <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Bộ sưu tập:</span>
        <Button size="sm" variant={!collectionId ? "default" : "outline"} onClick={() => { setCollectionId(""); setPage(1) }}>Tất cả</Button>{store.collections.map(c => <Button size="sm" variant={collectionId === c.id ? "default" : "outline"} key={c.id} onClick={() => { setCollectionId(c.id); setPage(1) }}>{c.title}</Button>)}</div>}
      <h2 className="text-xl font-semibold">Tất cả sản phẩm {products?.total != null && `(${products.total})`}</h2>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); setTerm(search.trim()); resetPage() }}>
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border bg-background px-3">
          <Search className="size-4" />
          <input aria-label="Tìm sản phẩm trong shop" className="w-full bg-transparent py-2.5 text-sm outline-none" value={search} maxLength={100} onChange={e => setSearch(e.target.value)} placeholder="Tìm sản phẩm..." />
        </label>
        <Button type="submit">Tìm kiếm</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Danh mục" value={category} onChange={e => { setCategory(e.target.value); resetPage() }} className="min-h-10 rounded-md border bg-background px-3 text-sm">
          <option value="">Mọi danh mục</option>{products?.categories?.map(x => <option key={x} value={x}>{x}</option>)}</select>
        <select aria-label="Hình thức giao" value={delivery} onChange={e => { setDelivery(e.target.value as typeof delivery); resetPage() }} className="min-h-10 rounded-md border bg-background px-3 text-sm">
          <option value="ALL">Mọi hình thức giao</option>
          <option value="INSTANT_STOCK">Giao tự động</option>
          <option value="MANUAL">Giao thủ công</option>
        </select>
        <select aria-label="Sắp xếp" value={sort} onChange={e => { setSort(e.target.value as typeof sort); resetPage() }} className="min-h-10 rounded-md border bg-background px-3 text-sm">
          <option value="NEWEST">Mới nhất</option>
          <option value="PRICE_ASC">Giá tăng dần</option>
          <option value="PRICE_DESC">Giá giảm dần</option>
          <option value="BEST_SELLING">Bán chạy</option>
          <option value="TOP_RATED">Đánh giá cao</option>
        </select>
        <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs">
          <input type="checkbox" checked={inStock} onChange={e => { setInStock(e.target.checked); resetPage() }} /> Còn hàng</label>
        <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs">
          <input type="checkbox" checked={warranty} onChange={e => { setWarranty(e.target.checked); resetPage() }} /> Có bảo hành</label>
        <form className="flex flex-wrap items-center gap-2" onSubmit={e => {
          e.preventDefault()
          const a = Number(minPrice) || 0, b = Number(maxPrice) || 0
          if (b && a > b) {
            setNotice("Khoảng giá không hợp lệ")
            return
          }
          setRange({ minPrice: a, maxPrice: b })
          resetPage()
        }}>
          <input type="number" min={0} max={1000000000} aria-label="Giá từ" placeholder="Giá từ" value={minPrice} onChange={e => setMinPrice(e.target.value)} className="w-28 rounded-md border bg-background p-2 text-sm" />
          <input type="number" min={0} max={1000000000} aria-label="Giá đến" placeholder="Giá đến" value={maxPrice} onChange={e => setMaxPrice(e.target.value)} className="w-28 rounded-md border bg-background p-2 text-sm" />
          <Button variant="outline" size="sm" type="submit">Lọc giá</Button>
        </form>
      </div>
      {loadingProducts ? <div className="h-44 animate-pulse rounded-lg bg-muted" aria-label="Đang tải sản phẩm" /> : !products?.items.length ? <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">Không có sản phẩm phù hợp với bộ lọc.</CardContent>
      </Card> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{products.items.map(p => <ProductCard key={p.id} p={p} />)}</div>}
      {pageCount > 1 && <div className="flex items-center justify-center gap-3">
        <Button variant="outline" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Trước</Button>
        <span className="text-sm">Trang {page}/{pageCount}</span>
        <Button variant="outline" disabled={page >= pageCount} onClick={() => setPage(p => p + 1)}>Sau</Button>
      </div>}
      <MarketStoreBundles storeId={store.id} />
    </section>}
    {tab === "reviews" && <section role="tabpanel" aria-label="Đánh giá shop" className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Đánh giá từ đơn mua đã xác minh</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loadingReviews ? <div className="h-20 animate-pulse rounded-lg bg-muted" /> : !reviews?.count ? <p className="text-sm text-muted-foreground">Chưa có đánh giá.</p> : <>
            <p className="font-semibold">{reviews.average.toFixed(1)} <Star className="inline size-4 fill-current text-primary" /> / 5 · {reviews.count} đánh giá</p>
            <div className="max-w-md space-y-1">{[5, 4, 3, 2, 1].map(stars => <div key={stars} className="flex items-center gap-2 text-xs">
              <span className="w-8">{stars} ★</span>
              <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary" style={{ width: `${100 * (reviews.distribution.find(d => d.stars === stars)?.count || 0) / reviews.count}%` }} />
              </div>
              <span className="w-10 text-right">{reviews.distribution.find(d => d.stars === stars)?.count || 0}</span>
            </div>)}</div></>}
          <div className="grid gap-3 lg:grid-cols-2">{reviews?.items.map(r => <article key={r.id} className="min-w-0 space-y-3 rounded-lg border p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="group relative flex min-w-0 items-center gap-2">
                <Avatar className="size-9">
                  <AvatarImage src={r.buyer?.avatar || undefined} />
                  <AvatarFallback>{r.buyer?.name?.slice(0, 1) || "K"}</AvatarFallback>
                </Avatar>{r.buyer ? <>
                  <Link href={`/u/${r.buyer.username}`} className="min-w-0 break-words font-medium text-primary hover:underline">{r.buyer.name}</Link>
                  <div className="pointer-events-none absolute left-0 top-full z-20 hidden w-64 overflow-hidden rounded-lg border bg-card shadow-xl group-hover:block group-focus-within:block">
                    <div className="h-20 bg-muted">{r.buyer.coverUrl && <img src={r.buyer.coverUrl} alt="" className="h-full w-full object-cover" />}</div>
                    <div className="p-3">
                      <span className="font-medium">{r.buyer.name}</span>
                      <p className="text-xs text-muted-foreground">@{r.buyer.username}</p>
                    </div>
                  </div></> : <strong>Người mua ẩn danh</strong>}</div>
              <span className="shrink-0 text-xs text-muted-foreground">{fmtDate(r.createdAt)}</span>
            </div>
            <p className="font-medium">{r.stars.toFixed(0)} ★</p>
            <p className="whitespace-pre-wrap break-words text-muted-foreground">{r.comment}</p>{r.reply && <div className="rounded-md bg-muted/50 p-3">
              <p className="text-xs font-semibold">Seller phản hồi</p>
              <p className="mt-1 whitespace-pre-wrap break-words">{r.reply}</p>
            </div>}<Button size="sm" variant="ghost" onClick={() => setFlagged(flagged === r.id ? null : r.id)}>
              <Flag className="size-3" /> Báo cáo đánh giá</Button>{flagged === r.id && <form className="space-y-2" onSubmit={e => { e.preventDefault(); flagReview.mutate({ reviewId: r.id, reason }) }}>
                <textarea className="w-full rounded-lg border bg-background p-2" minLength={15} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} placeholder="Lý do báo cáo (tối thiểu 15 ký tự)" />
                <Button size="sm" type="submit" disabled={reason.trim().length < 15 || flagReview.isPending}>Gửi báo cáo</Button>
              </form>}</article>)}</div>
        </CardContent>
      </Card>
    </section>}
    {tab === "about" && <section role="tabpanel" aria-label="Thông tin và chính sách gian hàng" className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Giờ hỗ trợ</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">{store.supportSchedule.length ? store.supportSchedule.map((s, i) => <p key={i}>{supportDays[s.dayOfWeek]}: {s.open}–{s.close}</p>) : <p className="text-muted-foreground">Seller chưa cập nhật giờ hỗ trợ.</p>}<p className="text-xs text-muted-foreground">Múi giờ: {store.supportTimezone}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Chính sách gian hàng</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">{store.policies.length ? store.policies.map(p => <div key={p.id} className="text-sm">
          <h3 className="font-medium">{p.title}</h3>
          <p className="mt-1 whitespace-pre-wrap break-words leading-6 text-muted-foreground">{p.content}</p>
        </div>) : <p className="text-sm text-muted-foreground">Seller chưa cập nhật chính sách. Điều kiện áp dụng cho từng đơn xem tại trang sản phẩm.</p>}</CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">Câu hỏi thường gặp</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">{store.faqs.length ? store.faqs.map(f => <details key={f.id} className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">{f.question}</summary>
          <p className="mt-3 whitespace-pre-wrap break-words leading-6 text-muted-foreground">{f.answer}</p>
        </details>) : <p className="text-sm text-muted-foreground">Chưa có FAQ.</p>}</CardContent>
      </Card>
    </section>}
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Flag className="size-4" /> Báo cáo gian hàng</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Báo cáo không tự động khóa gian hàng.</p>
        <textarea rows={3} minLength={20} maxLength={1500} value={reason} onChange={e => setReason(e.target.value)} className="w-full rounded-lg border bg-background p-3 text-sm" placeholder="Mô tả vấn đề (ít nhất 20 ký tự)" />
        <Button size="sm" variant="outline" disabled={report.isPending || reason.trim().length < 20} onClick={() => report.mutate({ storeId: store.id, reason })}>Gửi báo cáo shop</Button>
      </CardContent>
    </Card>
  </div>
}

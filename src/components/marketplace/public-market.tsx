"use client"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Search, Store, Package, ArrowRight, ShoppingCart, SlidersHorizontal, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export type MarketProductCardData = {
  id: string
  slug: string
  name: string
  category: string
  description: string
  price: number
  imageUrl?: string
  rating?: number | null
  ratingCount?: number
  sold?: number
  originalPrice?: number
  deliveryMode: string
  available: number
  warrantyHours?: number
  variationLabel?: string
  acceptingOrders?: boolean
  store: {
    id?: string
    slug: string
    name: string
    ownerType?: "SYSTEM" | "SELLER"
  }
}
export function ProductCard({ p }: { p: MarketProductCardData }) {
  const soldOut = p.deliveryMode === "INSTANT_STOCK" && p.available < 1
  const unavailable = soldOut || p.acceptingOrders === false
  const shippingLabel = p.deliveryMode === "MANUAL" ? "Giao theo thời gian thông báo" : "Giao tự động"
  return <Link href={`/marketplace/product/${p.slug}`} aria-label={`Xem ${p.name}`} className="group block h-full min-w-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
    <Card className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border-border/70 bg-card/90 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg">
      <div className="relative aspect-[16/10] overflow-hidden bg-muted" aria-hidden="true">
        {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.035]" /> : <div className="grid size-full place-items-center bg-gradient-to-br from-primary/10 via-muted to-muted"><Package className="size-10 text-primary/35" /></div>}
        {unavailable && <span className="absolute bottom-3 left-3 rounded-lg bg-background/95 px-2.5 py-1 text-xs font-semibold text-foreground shadow-sm">{soldOut ? "Hết hàng" : "Tạm ngừng bán"}</span>}
      </div>
      <CardContent className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
        <p className="line-clamp-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{p.category}</p>
        <h3 className="line-clamp-2 min-h-10 break-words text-sm font-semibold leading-5 transition-colors group-hover:text-primary sm:text-[15px]">{p.name}</h3>
        <p className="line-clamp-1 text-xs text-muted-foreground">{p.store.ownerType === "SYSTEM" ? "VNHost Official" : p.store.name}</p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {p.ratingCount && p.rating ? <span className="font-semibold text-amber-600">★ {p.rating.toFixed(1)} <span className="font-normal text-muted-foreground">({p.ratingCount})</span></span> : null}
          {typeof p.sold === "number" && p.sold > 0 && <span>{p.sold.toLocaleString("vi-VN")} đơn hoàn tất</span>}
        </div>
        {p.variationLabel && <span className="line-clamp-1 text-xs text-muted-foreground">{p.variationLabel}</span>}
        <div className="mt-auto space-y-2 border-t border-border/60 pt-3">
          <div className="flex flex-wrap items-baseline gap-2"><strong className="text-base font-bold tracking-tight text-primary sm:text-lg">{money(p.price)}</strong>{p.originalPrice && p.originalPrice > p.price && <s className="text-xs text-muted-foreground">{money(p.originalPrice)}</s>}</div>
          <p className="flex items-start gap-1.5 text-[11px] leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />{shippingLabel}{typeof p.warrantyHours === "number" && p.warrantyHours > 0 ? ` · Bảo hành ${p.warrantyHours} giờ` : ""}</p>
        </div>
      </CardContent>
    </Card>
  </Link>
}
export function MarketplaceCatalog({ scope = "OFFICIAL", home = false, flashOnly = false, persistFilters = false }: {
  scope?: "OFFICIAL" | "SELLER"
  home?: boolean
  flashOnly?: boolean
  persistFilters?: boolean
}) {
  const trpc = useTRPC()
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); searchRef.current?.focus(); searchRef.current?.select()
      }
    }
    window.addEventListener("keydown", onShortcut)
    return () => window.removeEventListener("keydown", onShortcut)
  }, [])
  const [search, setSearch] = useState("")
  const [term, setTerm] = useState("")
  const [category, setCategory] = useState("")
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<"NEWEST" | "PRICE_ASC" | "PRICE_DESC" | "POPULAR">("NEWEST")
  const [minPrice, setMinPrice] = useState("")
  const [maxPrice, setMaxPrice] = useState("")
  const [priceRange, setPriceRange] = useState({ minPrice: 0, maxPrice: 0 })
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const [filterReady, setFilterReady] = useState(false)
  useEffect(() => {
    if (!persistFilters) return
    const q = new URLSearchParams(window.location.search)
    const min = Math.max(0, Math.min(1000000000, Number(q.get("m_min")) || 0))
    const max = Math.max(0, Math.min(1000000000, Number(q.get("m_max")) || 0))
    setSearch(q.get("m_q") || ""); setTerm(q.get("m_q") || "")
    setCategory(q.get("m_cat") || "")
    setSort((["NEWEST", "PRICE_ASC", "PRICE_DESC", "POPULAR"].includes(q.get("m_sort") || "") ? q.get("m_sort") : "NEWEST") as typeof sort)
    setPriceRange({ minPrice: min, maxPrice: max }); setMinPrice(min ? String(min) : ""); setMaxPrice(max ? String(max) : "")
    setPage(Math.max(1, Math.min(1000, Number(q.get("m_page")) || 1)))
    setAdvancedOpen(Boolean(min || max))
    setFilterReady(true)
  }, [persistFilters])
  useEffect(() => {
    if (!persistFilters || !filterReady) return
    const q = new URLSearchParams(window.location.search)
    for (const key of ["m_q", "m_cat", "m_delivery", "m_sort", "m_min", "m_max", "m_page"]) q.delete(key)
    if (term) q.set("m_q", term)
    if (category) q.set("m_cat", category)
    if (sort !== "NEWEST") q.set("m_sort", sort)
    if (priceRange.minPrice) q.set("m_min", String(priceRange.minPrice))
    if (priceRange.maxPrice) q.set("m_max", String(priceRange.maxPrice))
    if (page > 1) q.set("m_page", String(page))
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${q.size ? "?" + q.toString() : ""}`)
  }, [persistFilters, filterReady, term, category, sort, priceRange, page])
  const { data: flags } = useQuery(trpc.marketplaceConfig.public.queryOptions())
  const { data: features } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: presentation } = useQuery(trpc.marketplacePresentation.public.queryOptions())
  const { data: categories } = useQuery(trpc.marketplace.categories.queryOptions({ scope }))
  const { data: products, isLoading, error } = useQuery(trpc.marketplace.list.queryOptions({ scope, flashOnly, search: term, category, page, deliveryMode: "ALL", sort, ...priceRange }))
  const save = useMutation(trpc.marketplaceExtensions.saveSearch.mutationOptions({ onSuccess: () => setNotice("Đã lưu tìm kiếm vào tài khoản."), onError: e => setNotice(e.message) }))
  const enabled = flags?.marketplaceEnabled && (scope === "OFFICIAL" ? flags.officialSalesEnabled : flags.sellerDiscoveryEnabled)
  const title = flashOnly ? "Ưu đãi đang diễn ra" : scope === "OFFICIAL" ? (presentation?.officialTitle || "Khám phá tài nguyên số") : "Sản phẩm từ gian hàng"
  const subtitle = scope === "OFFICIAL" ? (presentation?.officialSubtitle || "Sản phẩm chính thức từ VNHost.") : "Khám phá tài nguyên từ các gian hàng đã được duyệt."
  const applyPrice = () => {
    const a = Number(minPrice) || 0, b = Number(maxPrice) || 0
    if (a < 0 || b < 0 || !Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a > 1000000000 || b > 1000000000 || (b > 0 && a > b)) {
      setNotice("Khoảng giá không hợp lệ."); return
    }
    setPriceRange({ minPrice: a, maxPrice: b }); setPage(1); setNotice("")
  }
  return <section className="min-w-0 space-y-6" aria-label={title}>
    {!home && <header className="relative overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/10 via-card to-background px-5 py-7 sm:px-8 sm:py-10 lg:px-10">
      <div className="max-w-3xl space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary"><Store size={13}/> VNHost Marketplace</span>
        <h1 className="break-words text-2xl font-extrabold tracking-tight sm:text-3xl lg:text-4xl">{title}</h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">{subtitle}</p>
      </div>
    </header>}
    {flags && !enabled ? <Card><CardContent className="p-6 text-sm text-muted-foreground">Khu vực này đang tạm dừng bán hàng. Đơn đã mua vẫn có thể được xem trong tài khoản.</CardContent></Card> : <>
      <div className="space-y-3 rounded-2xl border bg-card/70 p-3 shadow-sm sm:p-4">
        <form className="flex min-w-0 flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); setTerm(search.trim()); setPage(1) }}>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-background px-3 transition focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/20">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input ref={searchRef} aria-label="Tìm sản phẩm" className="min-w-0 w-full bg-transparent py-3 text-sm outline-none" placeholder="Tìm tài nguyên, dịch vụ số..." value={search} maxLength={100} onChange={e => setSearch(e.target.value)} />
          </label>
          <Button type="submit" className="min-h-11 px-6">Tìm kiếm</Button>
        </form>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <select aria-label="Danh mục sản phẩm" value={category} onChange={e => { setCategory(e.target.value); setPage(1) }} className="min-h-10 min-w-0 max-w-full flex-1 rounded-xl border bg-background px-3 text-xs sm:flex-none sm:text-sm">
            <option value="">Tất cả danh mục</option>{categories?.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Sắp xếp sản phẩm" value={sort} onChange={e => { setSort(e.target.value as typeof sort); setPage(1) }} className="min-h-10 min-w-0 max-w-full flex-1 rounded-xl border bg-background px-3 text-xs sm:flex-none sm:text-sm">
            <option value="NEWEST">Mới nhất</option><option value="POPULAR">Được quan tâm</option>
            <option value="PRICE_ASC">Giá tăng dần</option><option value="PRICE_DESC">Giá giảm dần</option>
          </select>
          <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground sm:text-sm" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen(v => !v)}><SlidersHorizontal size={15}/> Lọc giá</button>
          {(term || category || priceRange.minPrice || priceRange.maxPrice) ? <button type="button" className="min-h-10 rounded-xl px-2 text-xs font-semibold text-primary hover:underline" onClick={() => { setSearch("");setTerm("");setCategory("");setMinPrice("");setMaxPrice("");setPriceRange({minPrice:0,maxPrice:0});setPage(1);setNotice("") }}>Xóa bộ lọc</button> : null}
        </div>
        {advancedOpen && <div className="flex flex-col gap-2 rounded-xl bg-muted/30 p-3 sm:flex-row sm:items-center" role="group" aria-label="Khoảng giá">
          <input aria-label="Giá từ" type="number" min={0} max={1000000000} value={minPrice} onChange={e => setMinPrice(e.target.value)} className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2.5 text-sm" placeholder="Giá từ (đ)" />
          <input aria-label="Giá đến" type="number" min={0} max={1000000000} value={maxPrice} onChange={e => setMaxPrice(e.target.value)} className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2.5 text-sm" placeholder="Giá đến (đ)" />
          <Button variant="outline" onClick={applyPrice}>Áp dụng</Button>
          {features?.savedSearches && term.length >= 2 && <Button variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ phrase: term, category, scope })}>Lưu tìm kiếm</Button>}
        </div>}
      </div>
      {features?.flashSales && !flashOnly && !home && <Link href="/marketplace/flash-sale" className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-4 py-2 text-xs font-semibold text-primary transition hover:bg-primary/10">Ưu đãi đang diễn ra <ArrowRight size={14}/></Link>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {error && <p role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">Không tải được danh sách sản phẩm. Vui lòng thử lại sau.</p>}
      {isLoading ? <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="Đang tải sản phẩm">{Array.from({length:8}, (_,i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-muted" />)}</div> :
        !products?.length ? <Card className="rounded-2xl"><CardContent className="flex min-h-48 flex-col items-center justify-center gap-2 p-6 text-center"><Package size={28} className="text-muted-foreground/60"/><p className="text-sm font-semibold">Không tìm thấy sản phẩm phù hợp</p><p className="text-xs text-muted-foreground">Thử từ khóa hoặc danh mục khác.</p></CardContent></Card> :
        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{products.map(p => <ProductCard key={p.id} p={p}/>)}</div>}
      <div className="flex items-center justify-center gap-3 pt-2"><Button variant="outline" disabled={page===1} onClick={() => setPage(p => Math.max(1,p-1))}>Trang trước</Button><span className="min-w-14 text-center text-xs font-medium text-muted-foreground">Trang {page}</span><Button variant="outline" disabled={!products || products.length<24} onClick={() => setPage(p => p+1)}>Trang sau</Button></div>
    </>}
  </section>
}
/** Homepage uses live database data and the original VNHost header/footer shell. */
export function MarketplaceHomepage() {
  const trpc = useTRPC()
  const { data: flags, isLoading, error } = useQuery(trpc.marketplaceConfig.public.queryOptions())
  if (isLoading)
    return <div className="min-h-48 animate-pulse rounded-lg bg-muted" aria-label="Đang tải trang chủ" />
  if (error)
    return <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">Chưa tải được cấu hình Marketplace.</p>
  if (!flags?.marketplaceEnabled || (!flags.officialSalesEnabled && !flags.sellerDiscoveryEnabled))
    return <div className="space-y-4">
      <h1 className="text-2xl font-bold">Dịch vụ VNHost</h1>
      <p className="text-sm text-muted-foreground">Chợ MMO hiện tạm đóng. Các dịch vụ VNHost khác vẫn hoạt động.</p>
      <Button asChild>
        <Link href="/dashboard">Đến Dashboard <ArrowRight size={16} />
        </Link>
      </Button>
    </div>
  return <div className="space-y-8">
    <header className="space-y-2">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Tài nguyên MMO trên VNHost</h1>
      <p className="text-sm text-muted-foreground">Khám phá những kênh bán đang hoạt động.</p>
    </header>
    <div className="flex flex-wrap gap-2">{flags.officialSalesEnabled && <Button asChild>
      <Link href="/marketplace">
        <ShoppingCart size={16} /> Mua tài nguyên VNHost</Link>
    </Button>}{flags.sellerDiscoveryEnabled && <Button variant="outline" asChild>
      <Link href="/shops">
        <Store size={16} /> Khám phá gian hàng</Link>
    </Button>}</div>
    {flags.officialSalesEnabled ? <MarketplaceCatalog scope="OFFICIAL" home /> : flags.sellerDiscoveryEnabled ? <MarketplaceCatalog scope="SELLER" home /> : null}
    {flags.sellerDiscoveryEnabled && <Card>
      <CardContent className="flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-semibold">Khám phá gian hàng Seller</h2>
          <p className="mt-1 text-sm text-muted-foreground">Xem sản phẩm từ Seller đã được VNHost phê duyệt hồ sơ.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/shops">Xem gian hàng <ArrowRight size={16} />
          </Link>
        </Button>
      </CardContent>
    </Card>}
  </div>
}

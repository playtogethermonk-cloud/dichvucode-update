"use client"
import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Store, ArrowUpRight, Search, Inbox, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function ShopsPage() {
  const trpc = useTRPC()
  const [search, setSearch] = useState("")
  const [term, setTerm] = useState("")
  const { data: flags } = useQuery(trpc.marketplaceConfig.public.queryOptions())
  const { data: presentation } = useQuery(trpc.marketplacePresentation.public.queryOptions())
  const { data, isLoading, error } = useQuery(trpc.marketplace.stores.queryOptions({ search: term }))
  const title = presentation?.shopsTitle || "Gian hàng trên VNHost"
  const subtitle = presentation?.shopsSubtitle || "Khám phá gian hàng được phê duyệt và các sản phẩm phù hợp."
  if (flags && (!flags.marketplaceEnabled || !flags.sellerDiscoveryEnabled))
    return <div className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Các gian hàng đang tạm ngừng hiển thị. Đơn hàng đã mua vẫn xem được trong tài khoản.</div>
  return <div className="min-w-0 space-y-7">
    <section className="relative overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/10 via-card to-background px-5 py-8 sm:px-8 sm:py-10 lg:px-10">
      <div className="max-w-3xl space-y-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/70 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-primary"><Store size={13}/> VNHost Marketplace</span>
        <h1 className="break-words text-2xl font-extrabold tracking-tight sm:text-3xl lg:text-4xl">{title}</h1>
        <p className="text-sm leading-6 text-muted-foreground sm:text-base">{subtitle}</p>
      </div>
    </section>
    <section className="space-y-5" aria-label="Danh bạ gian hàng">
      <form className="flex flex-col gap-2 rounded-2xl border bg-card/70 p-3 shadow-sm sm:flex-row sm:p-4" onSubmit={e => { e.preventDefault(); setTerm(search.trim()) }}>
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-background px-3 focus-within:ring-2 focus-within:ring-primary/20">
          <Search size={17} className="shrink-0 text-muted-foreground"/>
          <input aria-label="Tìm gian hàng" className="min-w-0 w-full bg-transparent py-3 text-sm outline-none" placeholder="Tìm tên gian hàng hoặc danh mục..." maxLength={80} value={search} onChange={e => setSearch(e.target.value)}/>
        </label>
        <Button type="submit" className="min-h-11 px-6">Tìm gian hàng</Button>
        {term && <Button type="button" variant="ghost" onClick={() => { setSearch(""); setTerm("") }}>Xóa lọc</Button>}
      </form>
      {error && <p role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">Không tải được danh sách gian hàng. Vui lòng thử lại.</p>}
      {isLoading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Đang tải gian hàng">{Array.from({length:6}, (_,i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-muted" />)}</div> :
        !data?.length ? <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-2xl border bg-card p-8 text-center"><Inbox size={30} className="text-muted-foreground/60"/><p className="text-sm font-semibold">{term ? "Không tìm thấy gian hàng phù hợp" : "Chưa có gian hàng đang hoạt động"}</p><p className="text-xs text-muted-foreground">Thử tìm theo tên hoặc danh mục khác.</p></div> :
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.map(shop => <Link href={`/shop/${shop.slug}`} key={shop.id} className="group block h-full min-w-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg">
            <div className="relative h-28 overflow-hidden bg-gradient-to-br from-primary/15 via-muted to-muted sm:h-32" aria-hidden="true">
              {shop.bannerUrl && <img src={shop.bannerUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.035]"/>}
              <div className="absolute inset-0 bg-gradient-to-t from-background/40 to-transparent"/>
            </div>
            <div className="flex flex-1 flex-col gap-3 p-5 pt-0">
              <div className="relative -mt-7 flex items-end justify-between gap-2">
                <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl border-4 border-card bg-muted text-primary shadow-sm" aria-hidden="true">
                  {shop.logoUrl ? <img src={shop.logoUrl} alt="" loading="lazy" className="size-full object-cover"/> : <Store size={24}/>}
                </div>
                {shop.category && <span className="min-w-0 max-w-[70%] truncate rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">{shop.category}</span>}
              </div>
              <div className="space-y-2"><h2 className="line-clamp-2 break-words text-base font-bold leading-6 transition-colors group-hover:text-primary">{shop.name}</h2>
                <p className="line-clamp-3 min-h-[60px] break-words text-sm leading-5 text-muted-foreground">{shop.description || "Khám phá các sản phẩm đang được gian hàng giới thiệu."}</p>
              </div>
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-border/60 pt-3 text-xs"><span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground"><ShieldCheck size={15} className="shrink-0 text-primary"/> Hồ sơ Seller đã duyệt</span><span className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary">Xem shop <ArrowUpRight size={14}/></span></div>
            </div>
          </article>
        </Link>)}</div>}
      <p className="text-xs leading-5 text-muted-foreground">Danh sách tối đa 60 gian hàng phù hợp, dữ liệu lấy trực tiếp từ hệ thống. Không hiển thị huy hiệu hoặc điểm uy tín chưa được xác minh.</p>
    </section>
    {flags?.sellerRegistrationEnabled && <section className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-primary/10 bg-primary/5 p-5 sm:flex-row sm:items-center sm:p-6">
      <div className="space-y-1"><h2 className="font-bold">Bạn muốn mở gian hàng?</h2><p className="text-sm text-muted-foreground">Đăng ký hồ sơ để Admin xem xét và phê duyệt.</p></div>
      <Button variant="outline" asChild><Link href="/seller/register">Đăng ký Seller <ArrowUpRight size={15}/></Link></Button>
    </section>}
  </div>
}

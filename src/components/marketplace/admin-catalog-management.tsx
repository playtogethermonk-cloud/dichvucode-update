"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Search, ShieldAlert, Store, Package, ArrowUpRight } from "lucide-react"

const money = (n: number) => `${n.toLocaleString("vi-VN")}đ`
const labels: Record<string, string> = {
  ALL: "Tất cả", ACTIVE: "Đang hoạt động", SUSPENDED: "Tạm khóa", CLOSED: "Đã đóng",
  PAUSED: "Tạm dừng", RESTRICTED: "Bị hạn chế", DELETED: "Đã xóa",
}

/** Real Admin procedures: never call seller procedures or simulate moderation. */
export function AdminMarketplaceCatalogManagement({ kind }: { kind: "stores" | "products" }) {
  const trpc = useTRPC()
  const qc = useQueryClient()
  const [search, setSearch] = useState("")
  const [term, setTerm] = useState("")
  const [page, setPage] = useState(1)
  const [storeStatus, setStoreStatus] = useState<"ALL" | "ACTIVE" | "SUSPENDED" | "CLOSED">("ALL")
  const [productStatus, setProductStatus] = useState<"ALL" | "ACTIVE" | "PAUSED" | "RESTRICTED" | "DELETED">("ALL")
  const [reason, setReason] = useState("")
  const [notice, setNotice] = useState("")
  const isStore = kind === "stores"
  const stores = useQuery({ ...trpc.adminMarketplaceCatalog.stores.queryOptions({ page, search: term, status: storeStatus }), enabled: isStore })
  const products = useQuery({ ...trpc.adminMarketplaceCatalog.products.queryOptions({ page, search: term, status: productStatus }), enabled: !isStore })
  const refresh = async () => qc.invalidateQueries({ queryKey: isStore ? trpc.adminMarketplaceCatalog.stores.queryKey() : trpc.adminMarketplaceCatalog.products.queryKey() })
  const editStore = useMutation(trpc.adminMarketplaceCatalog.setStoreStatus.mutationOptions({
    onSuccess: async () => { setNotice("Đã cập nhật gian hàng và ghi nhật ký."); setReason(""); await refresh() },
    onError: e => setNotice(e.message),
  }))
  const editProduct = useMutation(trpc.adminMarketplaceCatalog.moderateProduct.mutationOptions({
    onSuccess: async () => { setNotice("Đã cập nhật kiểm duyệt sản phẩm và ghi nhật ký."); setReason(""); await refresh() },
    onError: e => setNotice(e.message),
  }))
  const ready = reason.trim().length >= 10
  const busy = editStore.isPending || editProduct.isPending
  const approve = (message: string) => ready && !busy && window.confirm(message)
  const data = isStore ? stores.data : products.data
  const loading = isStore ? stores.isLoading : products.isLoading
  const error = isStore ? stores.error : products.error
  return <div className="mx-auto w-full max-w-7xl min-w-0 space-y-6 px-2 py-4 sm:px-5">
    <header className="space-y-1">
      <div className="flex items-center gap-2 text-primary">{isStore ? <Store size={20}/> : <Package size={20}/>}<span className="text-xs font-bold uppercase tracking-widest">Marketplace Admin</span></div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{isStore ? "Quản lý gian hàng" : "Kiểm duyệt sản phẩm"}</h1>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{isStore ?
        "Theo dõi tất cả gian hàng thật. Admin có thể khóa hoặc mở lại Seller; gian hàng chính thức của VNHost được bảo vệ." :
        "Rà sản phẩm Seller, hạn chế sản phẩm vi phạm và bỏ hạn chế khi đã xác minh. Sau khi bỏ hạn chế, Seller phải chủ động đăng lại."}</p>
    </header>
    <div className="rounded-2xl border bg-card p-4 sm:p-5 space-y-4">
      <form className="flex flex-col gap-3 sm:flex-row" onSubmit={e => { e.preventDefault(); setPage(1); setTerm(search.trim()) }}>
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 shrink-0 text-muted-foreground"/>
          <input className="min-w-0 w-full py-3 text-sm outline-none" placeholder={isStore ? "Tìm tên hoặc đường dẫn gian hàng" : "Tìm tên hoặc mã sản phẩm"} maxLength={80} value={search} onChange={e => setSearch(e.target.value)} aria-label="Tìm kiếm" />
        </label>
        {isStore ? <select aria-label="Trạng thái gian hàng" className="min-h-11 rounded-xl border bg-background px-3 text-sm" value={storeStatus} onChange={e => {setStoreStatus(e.target.value as typeof storeStatus); setPage(1)}}>
          {(["ALL", "ACTIVE", "SUSPENDED", "CLOSED"] as const).map(s => <option value={s} key={s}>{labels[s]}</option>)}
        </select> : <select aria-label="Trạng thái sản phẩm" className="min-h-11 rounded-xl border bg-background px-3 text-sm" value={productStatus} onChange={e => {setProductStatus(e.target.value as typeof productStatus); setPage(1)}}>
          {(["ALL", "ACTIVE", "PAUSED", "RESTRICTED", "DELETED"] as const).map(s => <option value={s} key={s}>{labels[s]}</option>)}
        </select>}
        <Button type="submit" className="min-h-11">Tìm kiếm</Button>
      </form>
      <label className="block text-sm font-medium">Lý do kiểm duyệt <span className="text-muted-foreground font-normal">(bắt buộc ít nhất 10 ký tự cho thao tác thay đổi)</span>
        <textarea rows={2} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} className="mt-2 w-full rounded-xl border bg-background p-3 text-sm" placeholder="Nhập lý do và căn cứ trước khi thao tác..."/>
      </label>
      {notice && <p role="status" className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">{notice}</p>}
      {error && <p role="alert" className="rounded-xl border border-destructive/40 p-3 text-sm text-destructive">Không tải được dữ liệu: {error.message}</p>}
      <p className="text-xs text-muted-foreground">{loading ? "Đang tải..." : `${data?.total ?? 0} kết quả · ${page} / ${Math.max(1, Math.ceil((data?.total || 0) / 20))}`}</p>
      {loading ? <div className="space-y-2">{[0,1,2,3].map(i => <div className="h-24 animate-pulse rounded-xl bg-muted" key={i}/>)}</div> :
      isStore ? (!stores.data?.items.length ? <p className="rounded-xl bg-muted/30 p-8 text-center text-sm text-muted-foreground">Không có gian hàng phù hợp.</p> :
        <div className="space-y-3">{stores.data.items.map(s => <article key={s.id} className="flex min-w-0 flex-col justify-between gap-4 rounded-xl border p-4 md:flex-row md:items-center">
          <div className="min-w-0 space-y-1.5"><div className="flex flex-wrap items-center gap-2"><h2 className="min-w-0 break-words font-semibold">{s.name}</h2><span className="rounded-full bg-muted px-2 py-0.5 text-xs">{labels[s.status] || s.status}</span>{s.ownerType === "SYSTEM" && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">VNHost Official</span>}</div>
            <p className="break-all text-xs text-muted-foreground">/{s.slug} · {s.category} · {s.acceptingOrders ? "Nhận đơn" : "Tạm ngừng nhận đơn"}</p>
            <p className="break-all text-xs text-muted-foreground">Mã: {s.id}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild><Link href={`/shop/${s.slug}`} target="_blank" rel="noopener noreferrer">Xem shop <ArrowUpRight size={14}/></Link></Button>
            {s.ownerType === "SELLER" && s.status === "ACTIVE" && <Button variant="outline" size="sm" disabled={!ready || busy} onClick={() => { if(approve(`Xác nhận tạm khóa gian hàng ${s.name}?`)) editStore.mutate({ id:s.id, action:"SUSPEND", reason }) }}><ShieldAlert size={14}/> Tạm khóa</Button>}
            {s.ownerType === "SELLER" && s.status === "SUSPENDED" && <Button size="sm" disabled={!ready || busy} onClick={() => { if(approve(`Xác nhận mở lại gian hàng ${s.name}?`)) editStore.mutate({ id:s.id, action:"REOPEN", reason }) }}>Mở lại</Button>}
          </div>
        </article>)}</div>) : (!products.data?.items.length ? <p className="rounded-xl bg-muted/30 p-8 text-center text-sm text-muted-foreground">Không có sản phẩm phù hợp.</p> :
        <div className="space-y-3">{products.data.items.map(p => <article key={p.id} className="flex min-w-0 flex-col justify-between gap-4 rounded-xl border p-4 md:flex-row md:items-center">
          <div className="min-w-0 space-y-1.5"><div className="flex flex-wrap items-center gap-2"><h2 className="break-words font-semibold">{p.name}</h2><span className="rounded-full bg-muted px-2 py-0.5 text-xs">{labels[p.status] || p.status}</span>{p.ownerType === "SYSTEM" && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">VNHost Official</span>}</div>
            <p className="text-sm font-bold text-primary">{money(p.price)}</p><p className="break-words text-xs text-muted-foreground">{p.store?.name || "Không có gian hàng"} · {p.category}</p><p className="break-all text-xs text-muted-foreground">Mã: {p.id}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2"><Button variant="outline" size="sm" asChild><Link href={`/marketplace/product/${p.slug}`} target="_blank" rel="noopener noreferrer">Xem sản phẩm <ArrowUpRight size={14}/></Link></Button>
            {p.ownerType === "SELLER" && ["ACTIVE", "PAUSED"].includes(p.status) && <Button size="sm" variant="outline" disabled={!ready || busy} onClick={() => { if(approve(`Xác nhận hạn chế sản phẩm ${p.name}?`)) editProduct.mutate({ id:p.id, action:"RESTRICT", reason }) }}><ShieldAlert size={14}/> Hạn chế</Button>}
            {p.ownerType === "SELLER" && p.status === "RESTRICTED" && <Button size="sm" disabled={!ready || busy} onClick={() => { if(approve(`Bỏ hạn chế sản phẩm ${p.name}? Sản phẩm chuyển về Tạm dừng.`)) editProduct.mutate({ id:p.id, action:"UNRESTRICT", reason }) }}>Bỏ hạn chế</Button>}
          </div>
        </article>)}</div>)}
      <div className="flex items-center justify-between gap-3 border-t pt-3"><Button variant="outline" disabled={page <= 1} onClick={() => setPage(p => Math.max(1,p-1))}>Trang trước</Button><span className="text-xs text-muted-foreground">Trang {page}</span><Button variant="outline" disabled={page*20 >= (data?.total || 0)} onClick={() => setPage(p => p+1)}>Trang sau</Button></div>
    </div>
  </div>
}

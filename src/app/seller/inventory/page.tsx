"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
export default function SellerInventoryPage() {
  const trpc = useTRPC(), qc = useQueryClient()
  const [search, setSearch] = useState("")
  const { data: products } = useQuery(trpc.marketplaceSellerProducts.searchActiveProducts.queryOptions({ search, deliveryMode: "INSTANT_STOCK" }))
  const [productId, setProductId] = useState(""), [lines, setLines] = useState(""), [error, setError] = useState(""), [notice, setNotice] = useState("")
  const choices = products || []
  const mutation = useMutation(trpc.marketplaceSellerProducts.addStock.mutationOptions({ onSuccess: async (d) => { setNotice(`Đã thêm ${d.added} tài nguyên vào kho.`); setLines(""); setError(""); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.searchActiveProducts.queryKey() }) }, onError: e => setError(e.message) }))
  return <div className="mx-auto max-w-4xl space-y-6">
    <MarketHeading title="Nhập kho giao hàng ngay" subtitle="Mỗi dòng tương ứng một tài nguyên duy nhất. Dữ liệu sẽ được mã hóa tại máy chủ và chỉ giao cho khách đã mua." />
    <div className="space-y-5 rounded-2xl border bg-card p-4 sm:p-7">
      <label className="block text-sm font-medium">Tìm sản phẩm giao ngay (tối đa 60 kết quả)<input value={search} onChange={e => setSearch(e.target.value)} className="mt-2 w-full rounded-xl border bg-background p-3" placeholder="Nhập tên sản phẩm để tìm trong toàn bộ gian hàng" />
      </label>
      <label className="block text-sm font-medium">Chọn sản phẩm giao ngay<select className="mt-2 w-full rounded-xl border bg-background p-3" value={productId} onChange={e => setProductId(e.target.value)}>
        <option value="">Chọn sản phẩm...</option>{choices.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </label>
      <label className="block text-sm font-medium">Danh sách tài nguyên (tối đa 100 dòng/lần)<textarea className="mt-2 min-h-52 w-full rounded-xl border bg-background p-3 font-mono text-sm" placeholder="Nhập mỗi dòng một tài nguyên thật của bạn" value={lines} onChange={e => setLines(e.target.value)} />
      </label>
      <p className="text-xs leading-5 text-muted-foreground">Chỉ nhập tài nguyên mà bạn có quyền bán/chuyển nhượng. Không nhập tài khoản đánh cắp hoặc dữ liệu cá nhân trái phép. Đảm bảo môi trường đã cấu hình ENCRYPTION_KEY.</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}{notice && <p className="text-sm text-emerald-700">{notice}</p>}
      <button disabled={!productId || !lines.trim() || mutation.isPending} className="w-full rounded-xl bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-50" onClick={() => { setError(""); setNotice(""); mutation.mutate({ productId, lines: lines.split(/\r?\n/).map(s => s.trim()).filter(Boolean) }) }}>Nhập hàng vào kho</button>
    </div>
    <SellerStockManagement />
  </div>
}
/** Paginated stock list. The plaintext of an AVAILABLE key is never part of list responses. */
function SellerStockManagement() {
  const trpc = useTRPC(), qc = useQueryClient(), [page, setPage] = useState(1), [status, setStatus] = useState<"ALL" | "AVAILABLE" | "RESERVED" | "DELIVERED" | "DISABLED">("ALL"), [productId, setProductId] = useState(""), [reveal, setReveal] = useState<{
    id: string
    content: string
  } | null>(null), [target, setTarget] = useState(""), [notice, setNotice] = useState("")
  const { data, refetch } = useQuery(trpc.marketplaceSellerProducts.myStockPage.queryOptions({ page, status, productId: productId || undefined }))
  const { data: products } = useQuery(trpc.marketplaceSellerProducts.searchActiveProducts.queryOptions({ search: "", deliveryMode: "INSTANT_STOCK" }))
  const view = useMutation(trpc.marketplaceSellerProducts.revealAvailableStock.mutationOptions({ onSuccess: (r, variables) => setReveal({ id: variables.stockId, content: r.content }), onError: e => setNotice(e.message) }))
  const transfer = useMutation(trpc.marketplaceSellerProducts.transferUnsoldStock.mutationOptions({ onSuccess: async () => { setNotice("Đã chuyển một mã chưa bán sang sản phẩm mới."); await refetch() }, onError: e => setNotice(e.message) }))
  const max = Math.max(1, Math.ceil((data?.total || 0) / 30))
  return <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
    <h2 className="text-lg font-semibold">Danh sách mã hàng ({data?.total || 0})</h2>
    <p className="text-xs text-muted-foreground">Danh sách phân trang, không chứa nội dung tài nguyên. Chỉ chủ shop có thể yêu cầu xem mã AVAILABLE, có ghi nhật ký.</p>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Lọc trạng thái kho" value={status} onChange={e => { setStatus(e.target.value as typeof status); setPage(1) }} className="rounded-lg border bg-background p-2 text-sm">{["ALL", "AVAILABLE", "RESERVED", "DELIVERED", "DISABLED"].map(x => <option value={x} key={x}>{x === "ALL" ? "Mọi trạng thái" : x}</option>)}</select>
      <select aria-label="Lọc theo sản phẩm" value={productId} onChange={e => { setProductId(e.target.value); setPage(1) }} className="min-w-0 max-w-full rounded-lg border bg-background p-2 text-sm">
        <option value="">Mọi sản phẩm</option>{products?.map(x => <option value={x.id} key={x.id}>{x.name}</option>)}</select>
    </div>
    <div className="space-y-2">{data?.items.map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
      <div className="min-w-0 space-y-1">
        <p className="break-all font-mono">{row.id}</p>
        <p className="text-muted-foreground">{row.status}{row.quarantined ? " · Lô cách ly" : ""}{row.disabledReason ? ` · ${row.disabledReason}` : ""}</p>
      </div>
      <div className="flex flex-wrap gap-2">{row.status === "AVAILABLE" && !row.quarantined && <button className="rounded-lg border px-3 py-2 font-medium text-primary" onClick={() => { setReveal(null); view.mutate({ stockId: row.id }) }}>Xem mã</button>}{row.status === "DISABLED" && row.disabledReason === "PRODUCT_DELETED" && !row.quarantined && <button className="rounded-lg border px-3 py-2" onClick={() => {
        if (!target) {
          setNotice("Chọn sản phẩm nhận bên dưới trước khi chuyển mã.")
          return
        }
        if (confirm("Chuyển mã chưa từng bán sang sản phẩm khác?"))
          transfer.mutate({ stockId: row.id, targetProductId: target })
      }}>Chuyển mã chưa bán</button>}</div>
    </div>)}</div>
    {data?.items.length === 0 && <p className="text-sm text-muted-foreground">Chưa có mã hàng phù hợp.</p>}
    <div className="flex items-center gap-2">
      <button disabled={page <= 1} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" onClick={() => setPage(p => Math.max(1, p - 1))}>Trước</button>
      <span className="text-sm">Trang {page}/{max}</span>
      <button disabled={page >= max} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" onClick={() => setPage(p => p + 1)}>Sau</button>
    </div>
    <label className="block text-sm">Sản phẩm nhận khi chuyển mã chưa bán<select className="mt-1 w-full rounded-lg border bg-background p-2" value={target} onChange={e => setTarget(e.target.value)}>
      <option value="">Chọn sản phẩm đang bán...</option>{products?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    </label>
    {reveal && <div className="rounded-lg border border-primary/30 bg-muted p-4">
      <div className="flex items-center justify-between">
        <strong className="text-sm">Nội dung mã {reveal.id}</strong>
        <button className="rounded-md border px-3 py-1 text-xs" onClick={() => setReveal(null)}>Ẩn mã</button>
      </div>
      <pre className="mt-3 max-h-52 overflow-auto whitespace-pre-wrap break-all text-xs select-text">{reveal.content}</pre>
      <p className="mt-2 text-xs text-muted-foreground">Không chia sẻ công khai. Thao tác xem được ghi nhật ký.</p>
    </div>}
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
  </section>
}

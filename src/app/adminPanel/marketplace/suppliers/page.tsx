"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function SuppliersPage() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data: suppliers } = useQuery(trpc.adminMarketplaceApi.list.queryOptions())
  const { data: listings } = useQuery(trpc.adminMarketplaceApi.listings.queryOptions())
  const { data: attempts } = useQuery(trpc.adminMarketplaceApi.purchases.queryOptions())
  const [name, setName] = useState(""), [origin, setOrigin] = useState(""), [apiKey, setApiKey] = useState(""), [selected, setSelected] = useState<string | null>(null), [view, setView] = useState<"balance" | "products" | null>(null)
  const [markupBps, setMarkupBps] = useState(2000), [toleranceBps, setToleranceBps] = useState(500), [notice, setNotice] = useState("")
  const [orderId, setOrderId] = useState(""), [proofReference, setProofReference] = useState(""), [evidenceNote, setEvidenceNote] = useState(""), [delivery, setDelivery] = useState("")
  const invalidate = async () => { await Promise.all([qc.invalidateQueries({ queryKey: trpc.adminMarketplaceApi.list.queryKey() }), qc.invalidateQueries({ queryKey: trpc.adminMarketplaceApi.listings.queryKey() }), qc.invalidateQueries({ queryKey: trpc.adminMarketplaceApi.purchases.queryKey() })]) }
  const success = async () => { setNotice("Đã cập nhật. Kiểm tra trạng thái trước khi mở giao dịch."); await invalidate() }
  const err = (e: { message: string }) => setNotice(e.message)
  const add = useMutation(trpc.adminMarketplaceApi.add.mutationOptions({ onSuccess: async () => { setName(""); setOrigin(""); setApiKey(""); await success() }, onError: err }))
  const test = useMutation(trpc.adminMarketplaceApi.testConnection.mutationOptions({ onSuccess: r => setNotice(`Kết nối thành công. Số dư nguồn: ${money(r.balance)}`), onError: err }))
  const update = useMutation(trpc.adminMarketplaceApi.update.mutationOptions({ onSuccess: success, onError: err }))
  const [editing, setEditing] = useState<string | null>(null)
  const toggle = useMutation(trpc.adminMarketplaceApi.setActive.mutationOptions({ onSuccess: success, onError: err }))
  const sync = useMutation(trpc.adminMarketplaceApi.sync.mutationOptions({ onSuccess: r => { setNotice(`Đồng bộ: ${r.updated} sản phẩm, tạm dừng ${r.paused}.`); invalidate() }, onError: err }))
  const importing = useMutation(trpc.adminMarketplaceApi.importProduct.mutationOptions({ onSuccess: r => { setNotice(r.message); invalidate() }, onError: err }))
  const listingToggle = useMutation(trpc.adminMarketplaceApi.updateListing.mutationOptions({ onSuccess: success, onError: err }))
  const reconcile = useMutation(trpc.adminMarketplaceApi.reconcilePurchase.mutationOptions({ onSuccess: async (r) => { setNotice(`Đối soát: ${r.status}`); await invalidate() }, onError: err }))
  const { data: profile, error: profileError, isLoading: loadingProfile } = useQuery({ ...trpc.adminMarketplaceApi.profile.queryOptions({ id: selected || "" }), enabled: !!selected && view === "balance", retry: false })
  const { data: preview, error: previewError, isLoading: loadingPreview } = useQuery({ ...trpc.adminMarketplaceApi.preview.queryOptions({ id: selected || "" }), enabled: !!selected && view === "products", retry: false })
  const cls = "mt-1 w-full min-w-0 rounded-xl border bg-background px-3 py-2.5 text-sm"
  const buyerOutput = delivery.split(/\r?\n/).map(x => x.trim()).filter(Boolean)
  return <div className="mx-auto max-w-6xl space-y-6 p-2 sm:p-5">
    <div>
      <h1 className="text-2xl font-extrabold">ShopClone7 API · Chỉ Admin</h1>
      <p className="mt-2 text-sm text-muted-foreground">Seller không được kết nối hay nhập hàng qua API. Hàng đồng bộ vào gian hàng chính thức và mặc định tạm dừng đến khi Admin mở bán. Lệnh mua tự động sử dụng nguồn Admin đã kích hoạt và worker Marketplace trên máy chủ.</p>
    </div>
    {notice && <p role="status" className="rounded-xl border bg-card p-3 text-sm">{notice}</p>}
    <form className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2 sm:p-6" onSubmit={e => { e.preventDefault(); setNotice(""); add.mutate({ name, origin, apiKey }) }}>
      <h2 className="text-lg font-bold sm:col-span-2">Thêm nhà cung cấp</h2>
      <label className="text-sm">Tên nguồn<input required minLength={3} value={name} onChange={e => setName(e.target.value)} className={cls} />
      </label>
      <label className="text-sm">URL website nhà cung cấp (HTTPS)<input type="url" required value={origin} onChange={e => setOrigin(e.target.value)} className={cls} placeholder="https://supplier.example/" />
      </label>
      <label className="text-sm sm:col-span-2">API Key<input autoComplete="off" type="password" required minLength={8} value={apiKey} onChange={e => setApiKey(e.target.value)} className={cls} />
      </label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button type="button" disabled={test.isPending || origin.length < 8 || apiKey.length < 8} onClick={() => test.mutate({ origin, apiKey })} className="rounded-xl border border-primary p-3 text-sm font-bold text-primary disabled:opacity-50">Kiểm tra URL & API Key</button>
        <button disabled={add.isPending} className="rounded-xl bg-primary p-3 font-bold text-primary-foreground disabled:opacity-50">Thêm kết nối</button>
      </div>
    </form>
    <section className="space-y-3">
      <h2 className="text-lg font-bold">Nhà cung cấp đã cấu hình</h2>{!suppliers?.length ? <p className="rounded-xl border p-4 text-sm">Chưa có nguồn API.</p> : suppliers.map(s => <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div>
          <strong>{s.name}</strong>
          <p className="mt-1 text-xs text-muted-foreground">{s.origin} · {s.active ? "Đang bật" : "Đã tắt"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => { setEditing(s.id); setName(s.name); setOrigin(s.origin); setApiKey("") }} className="rounded-lg border px-3 py-2 text-sm">Sửa</button>
          <button onClick={() => { setSelected(s.id); setView("balance") }} className="rounded-lg border px-3 py-2 text-sm">Số dư</button>
          <button onClick={() => { setSelected(s.id); setView("products") }} className="rounded-lg border px-3 py-2 text-sm">Xem hàng</button>
          <button disabled={sync.isPending || !s.active} onClick={() => sync.mutate({ supplierId: s.id })} className="rounded-lg border px-3 py-2 text-sm">Đồng bộ</button>
          <button disabled={toggle.isPending} onClick={() => toggle.mutate({ id: s.id, active: !s.active })} className="rounded-lg border px-3 py-2 text-sm">{s.active ? "Tắt nguồn" : "Bật nguồn"}</button>
        </div>
      </div>)}</section>
    {selected && view && <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-bold">{view === "balance" ? "Kiểm tra số dư API" : "Chọn sản phẩm nhập vào VNHost"}</h2>
      {view === "balance" ? (loadingProfile ? <p>Đang tải...</p> : profileError ? <p role="alert" className="text-red-600">{profileError.message}</p> : <p>Số dư nguồn: <strong>{money(Number(profile?.balance || 0))}</strong>
      </p>) : <>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Lợi nhuận cộng thêm (%)<input type="number" min={1} max={1000} value={markupBps / 100} onChange={e => setMarkupBps(Math.round(Number(e.target.value) * 100))} className={cls} />
          </label>
          <label className="text-sm">Dung sai tăng giá vốn tối đa (%)<input type="number" min={0} max={100} value={toleranceBps / 100} onChange={e => setToleranceBps(Math.round(Number(e.target.value) * 100))} className={cls} />
          </label>
        </div>
        {loadingPreview ? <p>Đang đọc danh sách...</p> : previewError ? <p role="alert" className="text-red-600">{previewError.message}</p> : <div className="max-h-[550px] space-y-3 overflow-y-auto">{preview?.map((c, i) => <div key={i} className="space-y-2 rounded-xl border p-3">
          <h3 className="font-semibold">{c.name}</h3>{c.products.map((p, j) => <div key={j} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm">
            <div className="min-w-0">
              <strong className="break-words">{p.name}</strong>
              <p className="text-xs text-muted-foreground">#{p.id} · Giá vốn {money(p.price)} · Kho {p.stock}</p>
            </div>
            <button disabled={importing.isPending || p.price < 1} onClick={() => importing.mutate({ supplierId: selected!, remoteProductId: p.id, markupBps, maxSourcePrice: Math.ceil(p.price * (10000 + toleranceBps) / 10000) })} className="rounded-lg border border-primary px-3 py-2 text-xs font-semibold text-primary disabled:opacity-40">Nhập sản phẩm</button>
          </div>)}</div>)}</div>}</>}
    </section>}
    {editing && <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-bold">Cập nhật nhà cung cấp</h2>
      <p className="text-xs text-muted-foreground">Có thể đổi URL, tên hoặc API Key. Để trống API Key để giữ khóa cũ.</p>
      <label className="block text-sm">Tên<input className={cls} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <label className="block text-sm">URL HTTPS<input className={cls} type="url" value={origin} onChange={e => setOrigin(e.target.value)} />
      </label>
      <label className="block text-sm">API Key mới (tùy chọn)<input className={cls} type="password" autoComplete="off" value={apiKey} onChange={e => setApiKey(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button type="button" className="rounded-lg bg-primary px-4 py-2 text-primary-foreground" disabled={update.isPending} onClick={() => update.mutate({ id: editing, name, origin, ...(apiKey ? { apiKey } : {}) })}>Lưu cập nhật</button>
        <button type="button" className="rounded-lg border px-4 py-2" onClick={() => setEditing(null)}>Đóng</button>
      </div>
    </section>}
    <section className="space-y-3">
      <h2 className="text-lg font-bold">Sản phẩm API chính thức</h2>
      <p className="text-xs text-muted-foreground">Sản phẩm chỉ bật được sau khi máy chủ cho phép mua API. Nếu tăng giá vốn vượt giới hạn hoặc kho hết, đồng bộ sẽ tạm dừng.</p>{!listings?.length ? <p className="rounded-xl border p-5 text-sm">Chưa nhập sản phẩm.</p> : listings.map(l => <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div className="min-w-0">
          <strong className="break-words">{l.name}</strong>
          <p className="text-xs text-muted-foreground">Giá {money(l.price)} · Giá vốn {money(l.sourcePrice)} · Tồn nguồn {l.stock} · {l.status}</p>
        </div>
        <button disabled={listingToggle.isPending} onClick={() => listingToggle.mutate({ productId: l.productId, active: !l.active })} className="rounded-lg border px-3 py-2 text-sm">{l.active ? "Tạm ngừng" : "Bật bán"}</button>
      </div>)}</section>
    <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-bold">Đối soát đơn API không rõ kết quả</h2>
      <p className="text-xs text-muted-foreground">Mỗi yêu cầu mua chỉ gửi một lần. Khi trạng thái UNKNOWN/SENDING, hãy kiểm tra đơn trực tiếp tại nhà cung cấp trước khi xác nhận. Không có nút Mua lại.</p>
      <div className="max-h-56 space-y-2 overflow-y-auto">{attempts?.map(a => <button key={a.id} className="block w-full rounded-lg border p-2 text-left text-xs" onClick={() => { setOrderId(a.orderId); setProofReference(a.providerOrderId) }}>{a.status} · Order: {a.orderId} · Supplier: {a.providerOrderId || "Chưa rõ"} · {a.errorCode}</button>)}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Order ID<input className={cls} value={orderId} onChange={e => setOrderId(e.target.value)} />
        </label>
        <label className="text-sm">Mã bằng chứng đối soát<input className={cls} value={proofReference} onChange={e => setProofReference(e.target.value)} />
        </label>
      </div>
      <label className="block text-sm">Ghi chú xác minh (ít nhất 20 ký tự)<textarea rows={2} className={cls} value={evidenceNote} onChange={e => setEvidenceNote(e.target.value)} />
      </label>
      <label className="block text-sm">Hàng đã được xác minh (mỗi dòng một tài nguyên, chỉ dùng khi xác minh mua thành công)<textarea rows={4} className={`${cls} font-mono`} value={delivery} onChange={e => setDelivery(e.target.value)} placeholder="Không dán hàng vào phần lý do, chỉ nhập tại đây" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button disabled={reconcile.isPending || proofReference.length < 6 || evidenceNote.length < 20 || buyerOutput.length === 0} onClick={() => {
          if (confirm("Đã xác minh nhà cung cấp THỰC SỰ giao các tài nguyên này?"))
            reconcile.mutate({ orderId, proofReference, note: evidenceNote, decision: "CONFIRMED", lines: buyerOutput })
        }} className="rounded-lg bg-primary px-4 py-3 text-sm text-primary-foreground disabled:opacity-40">Xác minh mua thành công & giao hàng</button>
        <button disabled={reconcile.isPending || proofReference.length < 6 || evidenceNote.length < 20} onClick={() => {
          if (confirm("Đã xác minh KHÔNG có đơn/không trừ tiền ở nhà cung cấp và muốn hủy, trả lại tiền giữ?"))
            reconcile.mutate({ orderId, proofReference, note: evidenceNote, decision: "NOT_PURCHASED" })
        }} className="rounded-lg border border-red-600 px-4 py-3 text-sm text-red-600 disabled:opacity-40">Xác minh chưa mua, trả tiền giữ</button>
      </div>
    </section>
  </div>
}

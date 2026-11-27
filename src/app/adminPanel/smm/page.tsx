"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
const baseInput = { name: "", endpoint: "", apiKey: "", currency: "USD" as const, fxVndPerCurrency: "25000", markupBps: 2000 }
export default function AdminSmmPage() {
  const trpc = useTRPC()
  const { data: info } = useQuery(trpc.adminSmm.info.queryOptions())
  const providers = useQuery(trpc.adminSmm.providers.queryOptions())
  const services = useQuery(trpc.adminSmm.services.queryOptions())
  const [form, setForm] = useState(baseInput)
  const [message, setMessage] = useState("")
  const [catalogPreviews, setCatalogPreviews] = useState<Record<string, {
    incoming: number; existing: number; newServices: number; missing: number;
    missingBps: number; missingSample: string[]; blocked: boolean; reason: string | null
  }>>({})
  const reload = async () => { await Promise.all([providers.refetch(), services.refetch()]) }
  const create = useMutation(trpc.adminSmm.createProvider.mutationOptions({ onSuccess: async () => { setForm(baseInput); setMessage("Đã thêm NCC (chưa kích hoạt)"); await reload() } }))
  const update = useMutation(trpc.adminSmm.updateProvider.mutationOptions({ onSuccess: async (_, variables) => {
    setCatalogPreviews(prev => { const next = { ...prev }; delete next[variables.id]; return next })
    await reload()
  } }))
  const test = useMutation(trpc.adminSmm.testConnection.mutationOptions({ onSuccess: r => setMessage(`NCC phản hồi: ${r.balance} ${r.currency}`) }))
  const previewSync = useMutation(trpc.adminSmm.previewSync.mutationOptions({
    onSuccess: (r, variables) => setCatalogPreviews(prev => ({ ...prev, [variables.id]: r })),
  }))
  const sync = useMutation(trpc.adminSmm.sync.mutationOptions({ onSuccess: async (r, variables) => {
    setMessage(`Đã đồng bộ ${r.processed} dịch vụ; ${r.preview.newServices} mới, ${r.preview.missing} ngừng cung cấp`)
    setCatalogPreviews(prev => { const next = { ...prev }; delete next[variables.id]; return next })
    await reload()
  } }))
  const visibility = useMutation(trpc.adminSmm.visibility.mutationOptions({ onSuccess: reload }))
  const error = create.error || update.error || test.error || previewSync.error || sync.error || visibility.error || providers.error || services.error
  const busy = create.isPending || update.isPending || test.isPending || previewSync.isPending || sync.isPending || visibility.isPending
  return <main className="space-y-6 p-4 sm:p-6">
    <header className="space-y-2"><h1 className="text-2xl font-semibold">SMM · Nhà cung cấp và danh mục</h1>
      <p className="text-sm text-muted-foreground">Quản trị SMM độc lập. Chưa mở giao dịch thật, hoàn tiền hay gửi đơn. Chế độ hiện tại: <strong>{info?.mode ?? "đang tải"}</strong>.</p></header>
    <nav aria-label="Quản trị SMM mở rộng" className="flex flex-wrap gap-3 text-sm">
      <Link href="/adminPanel/smm/menu" className="rounded border px-3 py-2 underline">Menu SMM</Link>
      <Link href="/adminPanel/smm/attribution" className="rounded border px-3 py-2 underline">Thống kê UTM</Link>
      <Link href="/adminPanel/smm/child" className="rounded border px-3 py-2 underline">Child Panel</Link>
      <Link href="/adminPanel/smm/support" className="rounded border px-3 py-2 underline">Hỗ trợ có ủy quyền</Link>
      <Link href="/adminPanel/smm/access" className="rounded border px-3 py-2 underline">Phân quyền Admin SMM</Link>
      <Link href="/adminPanel/smm/reports" className="rounded border px-3 py-2 underline">Báo cáo tài chính SMM (ước tính)</Link>
      <Link href="/adminPanel/smm/aftercare" className="rounded border px-3 py-2 underline">Duyệt yêu cầu hủy / Refill</Link>
      <Link href="/adminPanel/smm/reconciliation" className="rounded border px-3 py-2 underline">Đối soát trạng thái NCC (chỉ đọc)</Link>
      <Link href="/adminPanel/smm/pricing" className="rounded border px-3 py-2 underline">Giá VIP / CTV / đại lý</Link>
      <Link href="/adminPanel/smm/currency" className="rounded border px-3 py-2 underline">Tỷ giá hiển thị</Link>
      <Link href="/adminPanel/smm/notifications" className="rounded border px-3 py-2 underline">Thông báo SMM (giám sát)</Link>
      <Link href="/adminPanel/coupons" className="rounded border px-3 py-2 underline">Mã giảm giá chung (chọn phạm vi SMM)</Link>
    </nav>
    {error && <p role="alert" className="rounded border border-destructive p-3 text-destructive">{error.message}</p>}
    {message && <p role="status" className="rounded border p-3">{message}</p>}
    <section className="max-w-2xl space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Thêm nhà cung cấp</h2>
      <p className="text-xs text-muted-foreground">Chỉ HTTPS/443. Host phải nằm trong SMM_PROVIDER_HOST_ALLOWLIST trên máy chủ. API key được mã hóa và không hiển thị lại.</p>
      <form className="grid gap-3" onSubmit={e => { e.preventDefault(); create.mutate(form) }}>
        <label className="text-sm">Tên nhà cung cấp<input required minLength={2} maxLength={120} value={form.name} onChange={e => setForm(v => ({ ...v, name: e.target.value }))} className="mt-1 w-full rounded border bg-background p-2" /></label>
        <label className="text-sm">API endpoint HTTPS<input required type="url" placeholder="https://provider.example/api/v2" value={form.endpoint} onChange={e => setForm(v => ({ ...v, endpoint: e.target.value }))} className="mt-1 w-full rounded border bg-background p-2" /></label>
        <label className="text-sm">API key<input required type="password" minLength={8} maxLength={500} autoComplete="off" value={form.apiKey} onChange={e => setForm(v => ({ ...v, apiKey: e.target.value }))} className="mt-1 w-full rounded border bg-background p-2" /></label>
        <label className="text-sm">Tỷ giá VND / 1 đơn vị tiền NCC<input required inputMode="decimal" value={form.fxVndPerCurrency} onChange={e => setForm(v => ({ ...v, fxVndPerCurrency: e.target.value }))} className="mt-1 w-full rounded border bg-background p-2" /></label>
        <label className="text-sm">Lợi nhuận markup (basis points, 2000 = 20%)<input required type="number" min={0} max={1000000} value={form.markupBps} onChange={e => setForm(v => ({ ...v, markupBps: Number(e.target.value) }))} className="mt-1 w-full rounded border bg-background p-2" /></label>
        <button className="w-fit rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50" disabled={busy}>Lưu NCC ở trạng thái tắt</button>
      </form>
    </section>
    <section className="space-y-3"><h2 className="font-semibold">Nhà cung cấp ({providers.data?.length ?? 0})</h2>
      {providers.data?.map(p => <article key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
        <div><strong>{p.name}</strong><p className="break-all text-xs text-muted-foreground">{p.endpoint}</p>
          <p className="text-xs">{p.enabled ? "Đang bật" : "Đang tắt"} · {p.currency} · FX {p.fxVndPerCurrency} · Markup {p.markupBps / 100}%</p>
          {p.lastSyncError && <p className="text-xs text-destructive">Lỗi lần trước: {p.lastSyncError}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy || info?.mode === "disabled"} onClick={() => test.mutate({ id: p.id })} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Kiểm tra</button>
          <button disabled={busy || info?.mode === "disabled"} onClick={() => previewSync.mutate({ id: p.id })} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Xem trước đồng bộ</button>
          <button disabled={busy || info?.mode === "disabled" || !catalogPreviews[p.id] || catalogPreviews[p.id]?.blocked === true}
            onClick={() => {
              const diff = catalogPreviews[p.id]
              if (!diff) return
              if (window.confirm(`Đồng bộ ${diff.incoming} dịch vụ? ${diff.newServices} mới, ${diff.missing} sẽ ngừng khả dụng. VNHOST giữ nguyên trạng thái ẩn/hiện đã duyệt.`)) sync.mutate({ id: p.id })
            }} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Xác nhận đồng bộ</button>
          <button disabled={busy || info?.mode === "disabled"} onClick={() => update.mutate({ id: p.id, enabled: !p.enabled })} className="rounded border px-3 py-2 text-sm disabled:opacity-50">{p.enabled ? "Tắt" : "Bật"}</button>
          {catalogPreviews[p.id] && <p className="w-full text-xs" role="status">
            NCC trả {catalogPreviews[p.id].incoming} dịch vụ; hiện có {catalogPreviews[p.id].existing},
            thêm {catalogPreviews[p.id].newServices}, thiếu {catalogPreviews[p.id].missing} ({(catalogPreviews[p.id].missingBps / 100).toFixed(2)}%).
            {catalogPreviews[p.id].blocked
              ? <span className="font-semibold text-destructive"> TẠM CHẶN: {catalogPreviews[p.id].reason}</span>
              : <span> Đã vượt qua kiểm tra chênh lệch, cần xác nhận để ghi.</span>}
          </p>}
        </div>
      </article>)}</section>
    <section className="space-y-3"><h2 className="font-semibold">Dịch vụ đã đồng bộ ({services.data?.length ?? 0})</h2>
      <p className="text-xs text-muted-foreground">Mặc định mọi dịch vụ mới bị ẩn. Chỉ bật sau khi kiểm duyệt và xác nhận đơn giá. Một lượt đồng bộ làm biến mất quá 10% dịch vụ đang khả dụng sẽ bị chặn tự động.</p>
      {services.data?.map(s => <article key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
        <div><strong>{s.name}</strong><p className="text-muted-foreground">ID NCC {s.externalId} · {s.type} · {s.ratePerThousand}/1.000 · {s.min}–{s.max} · {s.available ? "Khả dụng" : "Ngừng cung cấp"}</p></div>
        <button disabled={busy || !s.available} onClick={() => visibility.mutate({ id: s.id, visible: !s.visible })} className="rounded border px-3 py-2 text-sm disabled:opacity-50">{s.visible ? "Ẩn" : "Duyệt hiển thị"}</button>
      </article>)}</section>
  </main>
}

"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
const statuses = ["PENDING", "NEEDS_INFO", "APPROVED", "REJECTED", "ALL"] as const
const labels: Record<string, string> = { PENDING: "Chờ duyệt", NEEDS_INFO: "Cần bổ sung", APPROVED: "Đã duyệt", REJECTED: "Từ chối", ALL: "Tất cả" }
export default function AdminSellerApplicationsPage() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<(typeof statuses)[number]>("PENDING")
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const { data, isLoading } = useQuery(trpc.adminMarketplaceSeller.list.queryOptions({ status, page }))
  const review = useMutation(trpc.adminMarketplaceSeller.review.mutationOptions({
    onSuccess: async () => { setSelected(null); setNote(""); setError(""); await queryClient.invalidateQueries({ queryKey: trpc.adminMarketplaceSeller.list.queryKey() }) },
    onError: e => setError(e.message),
  }))
  const active = data?.items.find(a => a.id === selected)
  const act = (action: "APPROVE" | "REJECT" | "NEEDS_INFO") => {
    if (!active)
      return
    if (!window.confirm(action === "APPROVE" ? `Phê duyệt gian hàng ${active.shopName}?` : `Xác nhận xử lý hồ sơ ${active.shopName}?`))
      return
    setError("")
    review.mutate({ id: active.id, action, note })
  }
  return <div className="mx-auto w-full max-w-7xl min-w-0 space-y-5 p-2 sm:p-5">
    <div>
      <h1 className="text-2xl font-bold">Hồ sơ đăng ký Seller</h1>
      <p className="mt-1 text-sm text-muted-foreground">Admin duyệt quyền mở gian hàng, không phải duyệt từng sản phẩm.</p>
    </div>
    <div className="flex flex-wrap gap-2">{statuses.map(s => <button key={s} onClick={() => { setStatus(s); setPage(1); setSelected(null) }} className={`rounded-xl px-3 py-2 text-sm font-medium ${status === s ? "bg-primary text-primary-foreground" : "border bg-card hover:bg-accent"}`}>{labels[s]}</button>)}</div>
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="min-w-0 space-y-3">
        <p className="text-sm text-muted-foreground">{isLoading ? "Đang tải..." : `${data?.total || 0} hồ sơ`}</p>
        {data?.items.map(a => <button key={a.id} onClick={() => { setSelected(a.id); setNote(""); setError("") }} className={`w-full rounded-2xl border p-4 text-left transition hover:border-primary ${selected === a.id ? "border-primary bg-muted/50/50 dark:bg-muted/20" : "bg-card"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{a.shopName}</strong>
            <span className="rounded-full bg-muted px-2 py-1 text-xs">{labels[a.status] || a.status}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{a.fullName} · {a.contactEmail}</p>
          <p className="mt-1 text-xs text-muted-foreground">/{a.shopSlug} · {a.category}</p>
        </button>)}
        {!isLoading && !data?.items.length && <div className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">Không có hồ sơ trong bộ lọc này.</div>}
        <div className="flex items-center justify-between gap-3">
          <button className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page === 1} onClick={() => setPage(n => n - 1)}>Trang trước</button>
          <span className="text-sm">Trang {page}</span>
          <button className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page * 20 >= (data?.total || 0)} onClick={() => setPage(n => n + 1)}>Trang sau</button>
        </div>
      </div>
      <div className="min-w-0 rounded-2xl border bg-card p-4 sm:p-6">{!active ? <p className="text-sm text-muted-foreground">Chọn một hồ sơ để xem chi tiết và xử lý.</p> : <div className="space-y-4">
        <h2 className="text-xl font-bold">{active.shopName}</h2>
        <div className="space-y-2 break-words text-sm">
          <p>
            <strong>Người đăng ký:</strong> {active.fullName}</p>
          <p>
            <strong>Điện thoại:</strong> {active.phone}</p>
          <p>
            <strong>Email:</strong> {active.contactEmail}</p>
          <p>
            <strong>Đường dẫn:</strong> /shop/{active.shopSlug}</p>
          <p>
            <strong>Ngành:</strong> {active.category}</p>
          <p>
            <strong>Mô tả:</strong> {active.description}</p>
          <p className="whitespace-pre-wrap">
            <strong>Nguồn hàng:</strong> {active.sourceDeclaration}</p>
        </div>
        {active.status === "PENDING" && <>
          <label className="block text-sm font-medium">Ghi chú / Lý do xử lý<textarea rows={4} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} className="mt-2 w-full rounded-xl border bg-background p-3 text-sm" placeholder="Bắt buộc ít nhất 10 ký tự khi từ chối hoặc yêu cầu bổ sung" />
          </label>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button disabled={review.isPending} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50" onClick={() => act("APPROVE")}>Phê duyệt</button>
            <button disabled={review.isPending || note.length < 10} className="rounded-xl border px-4 py-2.5 text-sm font-semibold disabled:opacity-40" onClick={() => act("NEEDS_INFO")}>Yêu cầu bổ sung</button>
            <button disabled={review.isPending || note.length < 10} className="rounded-xl border border-red-400 px-4 py-2.5 text-sm font-semibold text-red-600 disabled:opacity-40" onClick={() => act("REJECT")}>Từ chối</button>
          </div>
        </>}
      </div>}</div>
    </div>
  </div>
}

"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
export default function MarketplaceReportsAdmin() {
  const trpc = useTRPC(), qc = useQueryClient(), [status, setStatus] = useState<"OPEN" | "RESOLVED" | "DISMISSED" | "ALL">("OPEN"),
    [note, setNote] = useState(""), [notice, setNotice] = useState("")
  const { data } = useQuery(trpc.adminMarketplaceTrust.reports.queryOptions({ status }))
  const decide = useMutation(trpc.adminMarketplaceTrust.decideReport.mutationOptions({
    onSuccess: async () => { setNotice("Đã lưu quyết định"); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceTrust.reports.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  return <div className="mx-auto max-w-6xl space-y-5 p-3 sm:p-6">
    <h1 className="text-2xl font-bold">Báo cáo sản phẩm & gian hàng</h1>
    <p className="text-sm text-muted-foreground">Báo cáo không tự động khóa gian hàng. Admin kiểm tra bằng chứng và quyết định.</p>
    <div className="flex flex-wrap gap-2">{(["OPEN", "RESOLVED", "DISMISSED",
      "ALL"] as const).map(s => <button key={s} onClick={() => setStatus(s)} className={`rounded-lg border px-3 py-2 text-sm ${status === s ? "bg-primary text-primary-foreground" : ""}`}>{s}</button>)}</div>
    <label className="block text-sm">Ghi chú quyết định<textarea className="mt-1 w-full rounded-lg border bg-background p-3" value={note} onChange={e => setNote(e.target.value)} maxLength={1000} rows={2} />
    </label>{notice && <p role="status">{notice}</p>}
    <div className="grid gap-3">{data?.map(r => <article key={r.id} className="rounded-xl border bg-card p-4">
      <strong>{r.status}</strong>
      <p className="mt-2 break-words text-sm">{r.reason}</p>
      <p className="mt-2 break-all text-xs text-muted-foreground">Shop: {r.storeId} · Product: {r.productId || "(Gian hàng)"} · {new Date(r.createdAt).toLocaleString("vi-VN")}</p>{r.adminNote && <p className="text-xs text-muted-foreground">{r.adminNote}</p>}{r.status === "OPEN" && <div className="mt-3 flex flex-wrap gap-2">{([{ label: "Bỏ qua báo cáo", action: "DISMISS" }, { label: "Ẩn sản phẩm", action: "RESTRICT_PRODUCT" }, { label: "Đình chỉ gian hàng", action: "SUSPEND_STORE" }] as const).filter(x => x.action !== "RESTRICT_PRODUCT" || r.productId).map(a => <button key={a.action} disabled={note.trim().length < 12 || decide.isPending} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50" onClick={() => {
        if (confirm(`${a.label}?`))
          decide.mutate({ id: r.id, action: a.action, note })
      }}>{a.label}</button>)}</div>}</article>)}</div>
  </div>
}

"use client"
import { useClockNow } from "@/hooks/use-clock-now"
import { useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
const filters = ["RECONCILING", "DISPUTED", "AWAITING_SELLER", "PROCESSING", "DELIVERED", "COMPLETED", "CANCELLED", "ALL"] as const
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function AdminMarketOrders() {
  const now = useClockNow()

  const trpc = useTRPC(), qc = useQueryClient(), [status, setStatus] = useState<(typeof filters)[number]>("RECONCILING"), [page, setPage] = useState(1), [note, setNote] = useState(""), [partialAmounts, setPartialAmounts] = useState<Record<string, string>>({}), [notice, setNotice] = useState("")
  const { data, isLoading } = useQuery(trpc.adminMarketplaceOrders.list.queryOptions({ status, page }))
  const decide = useMutation(trpc.adminMarketplaceFinance.decideDispute.mutationOptions({ onSuccess: async () => { setNotice("Đã xử lý tranh chấp. Nếu bác khiếu nại, tiền vẫn giữ đến hết thời hạn bảo vệ."); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceOrders.list.queryKey() }) }, onError: e => setNotice(e.message) }))
  const reconcile = useMutation(trpc.adminMarketplaceFinance.reconcilePartiallyDelivered.mutationOptions({ onSuccess: async (r) => { setNotice(`Đã thu ${money(r.charged)}, giải phóng ${money(r.released)} từ tiền giữ. Đơn chuyển sang thời gian kiểm tra.`); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceOrders.list.queryKey() }) }, onError: e => setNotice(e.message) }))
  const partial = useMutation(trpc.adminMarketplaceFinance.partialRefundDispute.mutationOptions({ onSuccess: async (r) => { setNotice(`Đã hoàn ${money(r.refunded)} và quyết toán ${money(r.sellerNet)}; có bút toán sổ cái.`); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceOrders.list.queryKey() }) }, onError: e => setNotice(e.message) }))
  return <div className="space-y-5 p-2 sm:p-5">
    <div>
      <h1 className="text-2xl font-bold">Đơn hàng & đối soát Marketplace</h1>
      <p className="mt-1 text-sm text-muted-foreground">Chỉ giải quyết khiếu nại sau khi đối chiếu chứng cứ. Đơn API mất kết nối cần xác minh nhà cung cấp, không gọi mua lại.</p>
    </div>
    <label className="block text-sm">Ghi chú quyết định tranh chấp (tối thiểu 12 ký tự)<textarea value={note} maxLength={1000} onChange={e => setNote(e.target.value)} rows={2} className="mt-2 w-full rounded-lg border bg-background p-3" placeholder="Ghi rõ chứng cứ và lý do xử lý..." />
    </label>
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
    <div className="flex flex-wrap gap-2">{filters.map(f => <button key={f} onClick={() => { setStatus(f); setPage(1) }} className={`rounded-xl px-3 py-2 text-xs font-semibold ${f === status ? "bg-primary text-primary-foreground" : "border bg-card"}`}>{f}</button>)}</div>
    <div className="space-y-3">{isLoading ? <p>Đang tải...</p> : !data?.orders.length ? <p className="rounded-xl border bg-card p-6 text-sm">Không có đơn phù hợp.</p> : data.orders.map(o => <div key={o.id} className="min-w-0 space-y-2 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{o.productName}</strong>
        <span className="text-xs">{o.status} / {o.paymentStatus}</span>
      </div>
      <p className="text-sm">{o.quantity} sản phẩm · {money(o.total)} · {new Date(o.createdAt).toLocaleString("vi-VN")}</p>
      <p className="break-all text-xs text-muted-foreground">Mã đơn: {o.id}</p>
      {o.reviewDeadlineAt ? <p className="text-xs text-muted-foreground">Đến hạn quyết toán: {new Date(o.reviewDeadlineAt).toLocaleString("vi-VN")}</p> :
        ["DELIVERED", "DISPUTED"].includes(o.status) && <p className="text-xs font-semibold text-amber-700">Chưa có snapshot hạn escrow: phải chạy migration sau rà soát, tuyệt đối không quyết toán tự động.</p>}{o.deliveredQuantity > 0 && <p className="text-sm">Đã giao: {o.deliveredQuantity}/{o.quantity} tài nguyên · Đã giải phóng giữ tiền: {money(o.releasedAmount)}</p>}{o.status === "RECONCILING" && o.deliveredQuantity > 0 && o.deliveredQuantity < o.quantity && <button className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50" disabled={reconcile.isPending || note.trim().length < 12} onClick={() => {
        if (confirm("Đã đối chiếu đủ chứng cứ, xác nhận thu tiền số lượng đã giao và giải phóng tiền phần chưa giao?"))
          reconcile.mutate({ id: o.id, note })
      }}>Đối soát giao dở / hoàn tiền giữ</button>}{o.refundedAmount > 0 && <p className="text-sm font-semibold">Đã hoàn một phần: {money(o.refundedAmount)}</p>}{o.disputeReason && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Khiếu nại: {o.disputeReason}</p>}
      {o.status === "DISPUTED" && <div className="flex flex-wrap gap-2">
        <button disabled={decide.isPending || note.trim().length < 12} onClick={() => {
          if (confirm("Xác nhận hoàn tiền toàn bộ cho khách?"))
            decide.mutate({ id: o.id, decision: "REFUND", note })
        }} className="rounded-lg border border-red-500 px-3 py-2 text-sm text-red-700 disabled:opacity-40">Hoàn tiền khách</button>
        <button disabled={decide.isPending || note.trim().length < 12} onClick={() => {
          if (confirm("Bác khiếu nại? Tiền KHÔNG giải ngân sớm; chỉ quyết toán khi đủ hạn escrow của đơn."))
            decide.mutate({ id: o.id, decision: "RELEASE", note })
        }} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-40">Bác khiếu nại (tiếp tục giữ tiền)</button>
        <label className="flex w-full flex-wrap items-center gap-2 text-sm">Hoàn một phần (VND)<input type="number" min={1000} max={o.total - 1} step={1000} value={partialAmounts[o.id] || ""} onChange={e => setPartialAmounts(p => ({ ...p, [o.id]: e.target.value }))} placeholder="Nhập số tiền" className="w-44 rounded-lg border bg-background p-2" />
          <button className="rounded-lg border border-primary px-3 py-2 disabled:opacity-40" disabled={partial.isPending || !o.reviewDeadlineAt || new Date(o.reviewDeadlineAt).getTime() > now || note.trim().length < 12 || !Number.isSafeInteger(Number(partialAmounts[o.id])) || Number(partialAmounts[o.id]) < 1000 || Number(partialAmounts[o.id]) >= o.total} onClick={() => {
            const amount = Number(partialAmounts[o.id])
            if (confirm(`Xác nhận hoàn ${money(amount)} vào ví khách và quyết toán ngay phần còn lại ${money(o.total - amount)}? Hành động không thể hoàn tác.`))
              partial.mutate({ id: o.id, amount, note })
          }}>Hoàn một phần + quyết toán sau hạn</button>
        </label>
      </div>}</div>)}</div>
    <div className="flex items-center justify-between gap-2">
      <button disabled={page === 1} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40" onClick={() => setPage(x => x - 1)}>Trước</button>
      <span className="text-xs">Trang {page}</span>
      <button disabled={page * 20 >= (data?.total || 0)} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40" onClick={() => setPage(x => x + 1)}>Sau</button>
    </div>
  </div>
}

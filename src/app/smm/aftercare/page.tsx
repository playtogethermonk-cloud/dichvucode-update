"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"

export default function SmmAftercarePage() {
  const trpc = useTRPC()
  const info = useQuery(trpc.smm.info.queryOptions())
  const orders = useQuery(trpc.smm.aftercareOrders.queryOptions())
  const requests = useQuery(trpc.smm.aftercareRequests.queryOptions())
  const [orderId, setOrderId] = useState("")
  const [kind, setKind] = useState<"CANCEL" | "REFILL">("CANCEL")
  const [reason, setReason] = useState("")
  const [message, setMessage] = useState("")
  const submit = useMutation(trpc.smm.requestAftercare.mutationOptions({
    onSuccess: async result => { setMessage(result.idempotent ? "Yêu cầu đang chờ xử lý" : "Đã gửi yêu cầu nội bộ"); setReason(""); await requests.refetch() },
  }))
  const chosen = orders.data?.find(o => o.id === orderId)
  return <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
    <h1 className="text-2xl font-semibold">SMM · Yêu cầu hủy đơn / Refill</h1>
    <p className="text-sm text-muted-foreground">Đây chỉ là yêu cầu để nhân viên xem xét, không tự hủy đơn, kích hoạt Refill hoặc hoàn tiền ở NCC.</p>
    <Link className="text-sm underline" href="/smm">Trở lại SMM</Link>
    {info.data?.aftercareRequestsEnabled !== true && <p role="status" className="rounded border p-3 text-sm">Tính năng gửi yêu cầu đang tắt. Bạn vẫn có thể xem lịch sử các yêu cầu trước đó.</p>}
    {(submit.error || orders.error || requests.error) && <p role="alert" className="text-sm text-destructive">{(submit.error || orders.error || requests.error)?.message}</p>}
    {message && <p role="status" className="rounded border p-3">{message}</p>}
    <form className="space-y-3 rounded-xl border p-4" onSubmit={e => { e.preventDefault(); submit.mutate({ orderId, kind, reason }) }}>
      <h2 className="font-medium">Tạo yêu cầu</h2>
      <label className="block text-sm">Đơn hàng
        <select required value={orderId} onChange={e => setOrderId(e.target.value)} className="mt-1 w-full rounded border bg-background p-2">
          <option value="">Chọn đơn hợp lệ</option>
          {orders.data?.filter(o => o.canCancel || o.canRefill).map(o => <option key={o.id} value={o.id}>{o.id} – {o.status}</option>)}
        </select>
      </label>
      <label className="block text-sm">Loại yêu cầu
        <select value={kind} onChange={e => setKind(e.target.value as "CANCEL" | "REFILL")} className="mt-1 w-full rounded border bg-background p-2">
          <option value="CANCEL" disabled={chosen ? !chosen.canCancel : false}>Hủy đơn</option>
          <option value="REFILL" disabled={chosen ? !chosen.canRefill : false}>Bảo hành Refill</option>
        </select>
      </label>
      <label className="block text-sm">Lý do
        <textarea required minLength={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} className="mt-1 min-h-24 w-full rounded border bg-background p-2" />
      </label>
      <button type="submit" disabled={info.data?.aftercareRequestsEnabled !== true || submit.isPending || !orderId || !chosen || (kind === "CANCEL" ? !chosen.canCancel : !chosen.canRefill) || reason.trim().length < 3} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">Gửi yêu cầu</button>
    </form>
    <section className="space-y-2"><h2 className="font-medium">Yêu cầu đã gửi</h2>
      {requests.data?.map(r => <div key={r.id} className="rounded border p-3 text-sm">
        <strong>{r.kind} · {r.status}</strong><p>Đơn #{r.orderId.slice(-8)} · {r.reason}</p>
        {r.adminNote && <p className="text-muted-foreground">Phản hồi: {r.adminNote}</p>}
      </div>)}
      {!requests.data?.length && <p className="text-sm text-muted-foreground">Chưa có yêu cầu.</p>}
    </section>
  </main>
}

"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"

export default function AdminSmmAftercarePage() {
  const trpc = useTRPC()
  const info = useQuery(trpc.adminSmm.info.queryOptions())
  const entries = useQuery(trpc.adminSmm.aftercareRequests.queryOptions())
  const attempts = useQuery({ ...trpc.adminSmm.liveAftercareAttempts.queryOptions(), enabled: info.data?.liveAftercareEnabled === true })
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [message, setMessage] = useState("")
  const review = useMutation(trpc.adminSmm.reviewAftercare.mutationOptions({
    onSuccess: async result => { setMessage(result.supplierOutboxCreated
      ? "Đã tạo phiếu NCC một lần; worker sẽ gửi yêu cầu. Chưa xác nhận NCC xử lý hoặc hoàn tiền."
      : "Đã từ chối yêu cầu; không gửi NCC hoặc hoàn tiền."); await entries.refetch(); await attempts.refetch() },
  }))
  return <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
    <h1 className="text-2xl font-semibold">SMM · Duyệt yêu cầu hủy / Refill</h1>
    <p className="text-sm text-muted-foreground">Chấp thuận tạo phiếu gửi NCC thật một lần. Chỉ phản hồi ACK mới xác nhận NCC tiếp nhận yêu cầu; không tự hoàn tiền.</p>
    <Link href="/adminPanel/smm" className="text-sm underline">Quay về quản trị SMM</Link>
    {info.data?.aftercareRequestsEnabled !== true && <p role="status" className="rounded border p-3 text-sm">Chức năng duyệt nội bộ đang tắt. Bạn vẫn có thể xem lịch sử.</p>}
    {(entries.error || review.error) && <p role="alert" className="text-sm text-destructive">{(entries.error || review.error)?.message}</p>}
    {message && <p role="status" className="rounded border p-3 text-sm">{message}</p>}
    {entries.data?.map(r => <article key={r.id} className="space-y-2 rounded-xl border p-4 text-sm">
      <strong>{r.kind} · {r.status} · Đơn #{r.orderId.slice(-8)}</strong>
      <p>Khách: {r.userId} · Lý do: {r.reason}</p>
      {r.adminNote && <p className="text-muted-foreground">Ghi chú: {r.adminNote}</p>}
      {r.status === "PENDING" && <div className="space-y-2">
        <label className="block">Ghi chú xử lý (bắt buộc)
          <textarea minLength={3} maxLength={500} value={notes[r.id] ?? ""} onChange={e => setNotes(p => ({ ...p, [r.id]: e.target.value }))} className="mt-1 min-h-20 w-full rounded border bg-background p-2" />
        </label>
        <div className="flex gap-2">
          <button type="button" disabled={info.data?.liveAftercareEnabled !== true || review.isPending || (notes[r.id] ?? "").trim().length < 3} onClick={() => review.mutate({ requestId: r.id, decision: "APPROVED", adminNote: notes[r.id] })} className="rounded border px-3 py-2 disabled:opacity-50">Duyệt & tạo phiếu gửi NCC</button>
          <button type="button" disabled={info.data?.aftercareRequestsEnabled !== true || review.isPending || (notes[r.id] ?? "").trim().length < 3} onClick={() => review.mutate({ requestId: r.id, decision: "DECLINED", adminNote: notes[r.id] })} className="rounded border px-3 py-2 disabled:opacity-50">Từ chối</button>
        </div>
      </div>}
    </article>)}
    {!entries.data?.length && <p className="text-sm text-muted-foreground">Chưa có yêu cầu hỗ trợ SMM.</p>}
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Phiếu NCC thực tế (tối đa 100 phiếu gần nhất)</h2>
      <p className="text-sm text-muted-foreground">UNKNOWN/CLAIMED phải đối chiếu với NCC; không nhấn gửi lại và không hoàn tiền dựa trên phiếu này.</p>
      {attempts.data?.map(a => <div key={a.requestId} className="rounded-xl border p-3 text-sm">
        <strong>{a.kind} · {a.state}</strong> · Đơn #{a.orderId.slice(-8)}
        {a.supplierTicket && <p>Mã phản hồi NCC: {a.supplierTicket}</p>}
      </div>)}
      {attempts.error && <p role="alert" className="text-sm text-destructive">{attempts.error.message}</p>}
      {info.data?.liveAftercareEnabled !== true && <p className="text-sm">Chưa cấu hình kết nối hậu mãi live hoặc chưa có quyền xem phiếu.</p>}
    </section>
  </main>
}

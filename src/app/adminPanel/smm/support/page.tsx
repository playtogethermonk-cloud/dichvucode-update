"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
type Summary = { username: string; totalSmmOrders: number; recentSmmOrders: { id: string; status: string; createdAt: string }[] }
export default function AdminSmmSupportPage() {
  const trpc = useTRPC()
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const first = setTimeout(refresh, 0)
    const interval = setInterval(refresh, 30_000)
    return () => { clearTimeout(first); clearInterval(interval) }
  }, [])
  const requests = useQuery(trpc.adminSmm.supportRequests.queryOptions())
  const [userId, setUserId] = useState("")
  const [reason, setReason] = useState("")
  const [snapshot, setSnapshot] = useState<Summary | null>(null)
  const request = useMutation(trpc.adminSmm.requestSupport.mutationOptions({ onSuccess: async () => { setReason(""); await requests.refetch() } }))
  const view = useMutation(trpc.adminSmm.viewSupport.mutationOptions({ onSuccess: data => setSnapshot(data), onError: () => setSnapshot(null) }))
  return <main className="mx-auto max-w-4xl space-y-5 p-5">
    <h1 className="text-2xl font-semibold">Hỗ trợ khách SMM có ủy quyền</h1>
    <Link href="/adminPanel/smm" className="underline">Về quản trị SMM</Link>
    <p className="text-sm text-muted-foreground">Bạn phải xin khách chấp thuận trước mỗi lần xem tóm tắt. Không có đăng nhập hộ hoặc quyền sửa đơn, ví hay phiên trình duyệt của khách.</p>
    <form className="grid max-w-xl gap-3 rounded-lg border p-4" onSubmit={e => { e.preventDefault(); setSnapshot(null); request.mutate({ userId, reason }) }}>
      <label>ObjectId của khách<input className="mt-1 block w-full rounded border bg-background p-2" pattern="[a-fA-F0-9]{24}" value={userId} onChange={e=>setUserId(e.target.value)} required /></label>
      <label>Lý do hỗ trợ<textarea className="mt-1 block w-full rounded border bg-background p-2" required minLength={10} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} /></label>
      <button className="rounded border px-3 py-2 disabled:opacity-50" disabled={request.isPending}>Gửi yêu cầu xin quyền xem</button>
    </form>
    {requests.data?.map(row => {
      const active = row.status === "APPROVED" && now !== null && Boolean(row.approvedUntil && new Date(row.approvedUntil).getTime() > now)
      return <section key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
        <div><strong>{row.status}</strong> · khách {row.userId}<p className="text-muted-foreground">{row.reason}</p></div>
        {active && <button className="rounded border px-3 py-2 disabled:opacity-50" disabled={view.isPending} onClick={() => { setSnapshot(null); view.mutate({ grantId: row.id }) }}>Xem tóm tắt (ghi nhật ký)</button>}
      </section>
    })}
    {snapshot && <section className="space-y-2 rounded-lg border p-4"><h2 className="font-semibold">Tóm tắt được cấp quyền: {snapshot.username}</h2>
      <p>Tổng đơn SMM: {snapshot.totalSmmOrders}</p>
      {snapshot.recentSmmOrders.map(o => <p key={o.id} className="text-sm">{o.id} · {o.status} · {new Date(o.createdAt).toLocaleString("vi-VN")}</p>)}
      <p className="text-xs text-muted-foreground">Dữ liệu này chỉ để xem và đã ghi nhật ký. Tải lại trang sẽ không giữ bản sao.</p>
    </section>}
    {(request.error || requests.error || view.error) && <p role="alert" className="text-destructive">{(request.error || requests.error || view.error)?.message}</p>}
  </main>
}

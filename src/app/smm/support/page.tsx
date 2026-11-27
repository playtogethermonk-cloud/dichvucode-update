"use client"
import Link from "next/link"
import { useEffect, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
export default function MySmmSupportPage() {
  const trpc = useTRPC()
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const first = setTimeout(refresh, 0)
    const interval = setInterval(refresh, 30_000)
    return () => { clearTimeout(first); clearInterval(interval) }
  }, [])
  const requests = useQuery(trpc.smm.mySupportGrants.queryOptions())
  const decide = useMutation(trpc.smm.decideSupportGrant.mutationOptions({ onSuccess: () => requests.refetch() }))
  return <main className="mx-auto max-w-3xl space-y-5 p-5">
    <h1 className="text-2xl font-semibold">Chấp thuận hỗ trợ SMM</h1>
    <Link href="/smm" className="underline">Về danh mục SMM</Link>
    <p className="text-sm text-muted-foreground">Chỉ khi bạn đồng ý, đúng quản trị viên yêu cầu mới được xem tên tài khoản, tổng số đơn SMM và trạng thái 5 đơn gần đây trong 15 phút. Họ không được đăng nhập hộ, thay mật khẩu, xem ví, email hay link mục tiêu.</p>
    {requests.data?.enabled === false && <p className="rounded border p-3">Chức năng hỗ trợ có ủy quyền chưa bật.</p>}
    {requests.isLoading && <p>Đang tải...</p>}
    {requests.data?.requests.map(r => {
      const pending = r.status === "PENDING" && now !== null && new Date(r.requestExpiresAt).getTime() > now
      const active = r.status === "APPROVED" && now !== null && Boolean(r.approvedUntil && new Date(r.approvedUntil).getTime() > now)
      return <section key={r.id} className="space-y-2 rounded-lg border p-4 text-sm">
        <h2 className="font-semibold">Quản trị viên: {r.adminId}</h2>
        <p>Lý do: {r.reason}</p><p>Trạng thái: {r.status}{r.approvedUntil ? ` · Hết quyền lúc ${new Date(r.approvedUntil).toLocaleString("vi-VN")}` : ""}</p>
        {pending && <div className="flex flex-wrap gap-2"><button className="rounded border px-3 py-2 disabled:opacity-50" disabled={decide.isPending} onClick={() => decide.mutate({ grantId: r.id, decision: "APPROVE" })}>Đồng ý trong 15 phút</button><button disabled={decide.isPending} className="rounded border px-3 py-2" onClick={() => decide.mutate({ grantId: r.id, decision: "DENY" })}>Từ chối</button></div>}
        {active && <button disabled={decide.isPending} className="rounded border px-3 py-2" onClick={() => decide.mutate({ grantId: r.id, decision: "REVOKE" })}>Thu hồi ngay</button>}
      </section>
    })}
    {requests.data?.enabled && <section className="space-y-2 rounded-lg border p-4 text-sm">
      <h2 className="font-semibold">Nhật ký quản trị viên đã xem (30 gần nhất)</h2>
      {!requests.data.views.length && <p>Chưa có lượt xem.</p>}
      {requests.data.views.map((v, index) => <p key={`${v.grantId}-${index}`}>
        Admin {v.adminId} · {new Date(v.viewedAt).toLocaleString("vi-VN")} · Yêu cầu {v.grantId}
      </p>)}
    </section>}
    {(requests.error || decide.error) && <p role="alert" className="text-destructive">{(requests.error || decide.error)?.message}</p>}
  </main>
}

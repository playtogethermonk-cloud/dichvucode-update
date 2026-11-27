"use client"
import Link from "next/link"
import { useQuery, useMutation } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
export default function SmmSessionsPage() {
  const trpc = useTRPC()
  const sessions = useQuery(trpc.smm.browserSessions.queryOptions())
  const revoke = useMutation(trpc.smm.revokeBrowserSession.mutationOptions({ onSuccess: () => sessions.refetch() }))
  return <main className="mx-auto max-w-3xl space-y-4 p-5">
    <h1 className="text-2xl font-semibold">Các phiên đăng nhập</h1>
    <Link href="/smm" className="underline">Về SMM</Link>
    <p className="text-sm text-muted-foreground">Quản lý phiên trình duyệt đã được đăng ký khi hệ thống bật bảo vệ phiên nâng cao. Phiên hiện tại có thể kết thúc bằng nút Đăng xuất VNHOST.</p>
    {sessions.isLoading && <p>Đang tải phiên...</p>}
    {sessions.error && <p role="alert">Không thể tải thông tin phiên.</p>}
    {sessions.data?.enabled === false && <p className="rounded border p-3">Chức năng quản lý phiên chưa bật. Việc thu hồi phiên cũ không áp dụng cho tài khoản trước khi kích hoạt.</p>}
    {sessions.data?.sessions.map(s => <section key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded border p-3 text-sm">
      <div><strong>{s.deviceLabel}</strong>{s.current && <span> · Phiên này</span>}<p>Đăng nhập: {new Date(s.createdAt).toLocaleString("vi-VN")}</p><p>Hết hạn: {new Date(s.expiresAt).toLocaleString("vi-VN")}</p></div>
      {!s.current && <button className="rounded border px-3 py-2 disabled:opacity-50" disabled={revoke.isPending} onClick={() => revoke.mutate({ sessionId: s.id })}>Thu hồi phiên</button>}
    </section>)}
    {revoke.error && <p role="alert" className="text-destructive">Không thể thu hồi phiên, vui lòng thử lại.</p>}
  </main>
}

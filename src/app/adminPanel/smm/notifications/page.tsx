"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"

/** Read-only diagnostics. There is no send/retry button on purpose. */
export default function SmmNotificationAdminPage() {
  const trpc = useTRPC()
  const query = useQuery(trpc.adminSmm.notificationOutboxSummary.queryOptions())
  const data = query.data
  return <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
    <h1 className="text-2xl font-semibold">SMM · Hàng đợi thông báo</h1>
    <p className="text-sm text-muted-foreground">Trạng thái Email/Telegram của SMM. Chế độ chỉ xem; không phát lại thông báo không rõ kết quả.</p>
    <Link href="/adminPanel/smm" className="text-sm underline">Về quản trị SMM</Link>
    {query.error && <p role="alert" className="text-destructive">Không thể đọc thống kê hàng đợi.</p>}
    {data && <section className="space-y-3 rounded-xl border p-4">
      <p>Cho phép gửi: <strong>{data.deliveryEnabled ? "Bật" : "Tắt"}</strong></p>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        {([{name:"Chờ", count:data.pending},{name:"Đang gửi (không tự thử lại)", count:data.sending},
          {name:"Đã gửi", count:data.sent},{name:"Cần kiểm tra", count:data.needsReview},
          {name:"Bỏ qua", count:data.suppressed}]).map(item => <div key={item.name} className="rounded border p-3">
          <dt className="text-muted-foreground">{item.name}</dt><dd className="text-lg font-semibold">{item.count}</dd>
        </div>)}
      </dl>
    </section>}
  </main>
}

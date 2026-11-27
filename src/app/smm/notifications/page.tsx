"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"

/** Opt-in control only. Does not send messages or initiate an SMM order. */
export default function SmmNotificationsPage() {
  const trpc = useTRPC()
  const preferences = useQuery(trpc.smm.notificationPreferences.queryOptions())
  const [draft, setDraft] = useState<{ emailEnabled: boolean; telegramEnabled: boolean } | null>(null)
  const [message, setMessage] = useState("")
  const form = draft ?? {
    emailEnabled: preferences.data?.emailEnabled ?? false,
    telegramEnabled: preferences.data?.telegramEnabled ?? false,
  }
  const save = useMutation(trpc.smm.setNotificationPreferences.mutationOptions({
    onSuccess: async () => {
      setMessage("Đã lưu tùy chọn nhận thông báo.")
      setDraft(null)
      await preferences.refetch()
    },
  }))
  return <MarketAppFrame><main className="mx-auto max-w-2xl space-y-5 p-4">
    <MarketHeading title="Thông báo đơn SMM" subtitle="Chọn kênh nhận cập nhật đơn hàng; mặc định không gửi." />
    <Link href="/smm" className="text-sm underline">Trở lại SMM</Link>
    <section className="space-y-4 rounded-xl border p-4">
      <p className="text-sm">Gửi thông báo hệ thống hiện: <strong>{preferences.data?.deliveryEnabled ? "Được quản trị viên bật" : "Đang tắt"}</strong>. Bật tùy chọn không có nghĩa hệ thống sẽ gửi ngay.</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.emailEnabled} disabled={preferences.isLoading || save.isPending}
          onChange={e => { setDraft({ ...form, emailEnabled: e.target.checked }); setMessage("") }} />
        Nhận thông báo Email (chỉ email đã xác thực)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.telegramEnabled} disabled={preferences.isLoading || save.isPending}
          onChange={e => { setDraft({ ...form, telegramEnabled: e.target.checked }); setMessage("") }} />
        Nhận thông báo Telegram (cần liên kết tài khoản Telegram)
      </label>
      <button type="button" disabled={preferences.isLoading || save.isPending || !draft}
        onClick={() => save.mutate(form)} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">
        Lưu tùy chọn
      </button>
      {message && <p role="status" className="text-sm">{message}</p>}
      {(preferences.error || save.error) && <p role="alert" className="text-sm text-destructive">{preferences.error?.message || save.error?.message}</p>}
      <p className="text-xs text-muted-foreground">Email/Telegram chỉ dùng cho các thay đổi trạng thái đơn SMM đã xác nhận. Không gửi thông tin ví, URL mục tiêu hoặc khóa API.</p>
    </section>
  </main></MarketAppFrame>
}

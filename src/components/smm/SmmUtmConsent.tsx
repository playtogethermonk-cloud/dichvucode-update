"use client"
import { useEffect, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
/** No tracking without a deliberate button click. No cookie, IP or user identifier is stored. */
export function SmmUtmConsent() {
  const trpc = useTRPC()
  const [source, setSource] = useState("")
  const [medium, setMedium] = useState("")
  const [campaign, setCampaign] = useState("")
  const [dismissed, setDismissed] = useState(false)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setSource(params.get("utm_source") || "")
    setMedium(params.get("utm_medium") || "")
    setCampaign(params.get("utm_campaign") || "")
  }, [])
  const record = useMutation(trpc.smm.recordUtm.mutationOptions({ onSuccess: () => setDismissed(true) }))
  if (!source || dismissed) return null
  return <aside className="space-y-2 rounded-lg border p-3 text-sm" aria-label="Đồng ý thống kê nguồn truy cập">
    <p>Cho phép ghi nhận nguồn giới thiệu <strong>{source.slice(0, 60)}</strong> dưới dạng số lượt tổng hợp trong 90 ngày? Không lưu IP hoặc danh tính của bạn.</p>
    <div className="flex gap-3"><button className="rounded border px-3 py-1.5 disabled:opacity-50" disabled={record.isPending} onClick={() => record.mutate({ consent: true, source, medium, campaign })}>Đồng ý thống kê</button>
      <button className="rounded border px-3 py-1.5" onClick={() => setDismissed(true)}>Không đồng ý</button></div>
    {record.error && <p role="alert" className="text-destructive">Không thể ghi thống kê; chức năng có thể đang tắt.</p>}
  </aside>
}

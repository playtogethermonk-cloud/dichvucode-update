"use client"
import { useState } from "react"
import Link from "next/link"
import { useQuery, useMutation } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"

export default function SmmApiPage() {
  const trpc = useTRPC()
  const info = useQuery(trpc.smm.info.queryOptions())
  const existing = useQuery(trpc.smm.apiKeyInfo.queryOptions())
  const [label, setLabel] = useState("Đại lý SMM")
  const [scope, setScope] = useState<"read" | "orders.write">("read")
  const [allowedIps, setAllowedIps] = useState("")
  const [plainKey, setPlainKey] = useState("")
  const rotate = useMutation(trpc.smm.rotateApiKey.mutationOptions({ onSuccess: async data => { setPlainKey(data.key); await existing.refetch() } }))
  const revoke = useMutation(trpc.smm.revokeApiKey.mutationOptions({ onSuccess: async () => { setPlainKey(""); await existing.refetch() } }))
  return <MarketAppFrame><main className="mx-auto max-w-3xl space-y-5 p-4">
    <MarketHeading title="API đại lý SMMv2" subtitle="Khóa API riêng, không sử dụng API Key VNHOST cũ. Đặt đơn thật chỉ bằng khóa có quyền orders.write do chính bạn chủ động cấp." />
    <Link href="/smm" className="text-sm underline">Về trang SMM</Link>
    <section className="space-y-3 rounded-xl border p-4">
      <p className="text-sm">Chế độ SMM: {info.data?.mode ?? "đang tải"}. API chỉ đọc: <strong>{info.data?.readOnlyApiEnabled ? "được quản trị viên bật" : "đang tắt"}</strong>. API đặt đơn <strong>{info.data?.writeApiEnabled ? "có thể cấp quyền riêng" : "chưa mở"}</strong>. Cancel/refill chỉ qua phiếu xét duyệt nội bộ.</p>
      <p className="text-xs text-muted-foreground">Máy chủ phải cấu hình <code>SMM_READONLY_API_ENABLED=true</code> và chế độ SMM khác disabled trước khi cấp khóa. Khóa mới tự hết hạn sau 90 ngày.</p>
      <p className="text-sm">Khóa hiện tại: {existing.data?.prefix ?? "Chưa có"} · Trạng thái: {existing.data?.status ?? "Chưa cấp"} {existing.data?.expiresAt && <>· Hết hạn: {new Date(existing.data.expiresAt).toLocaleString("vi-VN")}</>}</p>
      <label className="block text-sm">Tên gợi nhớ khóa
        <input maxLength={80} value={label} onChange={e=>setLabel(e.target.value)} className="mt-1 block w-full rounded border bg-background p-2" />
      </label>
      <label className="block text-sm">Quyền API khi tạo khóa mới
        <select value={scope} onChange={e => setScope(e.target.value as "read" | "orders.write")}
          className="mt-1 block w-full rounded border bg-background p-2">
          <option value="read">Chỉ đọc: dịch vụ, báo giá, số dư, trạng thái</option>
          {info.data?.writeApiEnabled && <option value="orders.write">Đọc + đặt đơn thật (giữ tiền ví)</option>}
        </select>
      </label>
      {scope === "orders.write" && <p role="alert" className="rounded border p-3 text-sm">
        Khóa này có thể đặt đơn và giữ tiền thật từ ví VNHOST. Bắt buộc giới hạn IP máy chủ đại lý và cấu hình reverse proxy tin cậy.
      </p>}
      {scope === "orders.write" && <label className="block text-sm">IP máy chủ đại lý được phép (tối đa 10 IP, cách nhau bằng dấu phẩy hoặc xuống dòng)
        <textarea value={allowedIps} onChange={e => setAllowedIps(e.target.value)} rows={2}
          placeholder="203.0.113.10" className="mt-1 block w-full rounded border bg-background p-2" />
      </label>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={rotate.isPending || revoke.isPending || !info.data?.readOnlyApiEnabled || label.trim().length < 2 || (scope === "orders.write" && !allowedIps.trim())}
          onClick={() => { setPlainKey(""); rotate.mutate({ label, scope, ipWhitelist: scope === "orders.write"
            ? allowedIps.split(/[,\n]/).map(ip => ip.trim()).filter(Boolean) : [] }) }} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">Tạo / thay khóa</button>
        <button type="button" disabled={rotate.isPending || revoke.isPending || !existing.data || existing.data.status !== "active"}
          onClick={() => revoke.mutate()} className="rounded border px-4 py-2 disabled:opacity-50">Thu hồi khóa</button>
      </div>
      {(rotate.error || revoke.error) && <p role="alert" className="text-destructive">{rotate.error?.message || revoke.error?.message}</p>}
      {plainKey && <div role="status" className="space-y-2 rounded-lg border p-3">
        <strong>Chỉ hiển thị khóa một lần. Hãy cất giữ an toàn.</strong>
        <code className="block break-all text-sm">{plainKey}</code>
        <button type="button" onClick={() => { void navigator.clipboard.writeText(plainKey) }} className="rounded border px-3 py-2 text-sm">Sao chép khóa</button>
      </div>}
    </section>
    <section className="space-y-2 rounded-xl border p-4 text-sm">
      <h2 className="font-semibold">Hợp đồng tương thích (POST /api/v2)</h2>
      <p>Gửi biểu mẫu <code>application/x-www-form-urlencoded</code> có <code>key</code> và <code>action</code>.</p>
      <p>Đọc: <code>services</code>, <code>balance</code>, <code>status</code> (với <code>order</code> hoặc tối đa 50 mã trong <code>orders</code>) và <code>quote</code> bằng service + quantity.</p>
      <p>Đặt đơn: <code>action=add</code>, cùng <code>service</code>, <code>link</code>, <code>quantity</code>, <code>expected_total_vnd</code>, <code>request_id</code> duy nhất (10–100 ký tự). Khóa phải có quyền <code>orders.write</code>. Trả HTTP 202 nghĩa là đã xếp hàng và giữ tiền, <strong>không có nghĩa NCC đã nhận đơn</strong>.</p>
      <p><code>cancel/refill</code> hiện phải gửi qua phiếu hậu mãi và admin phê duyệt, không có giao dịch hậu mãi trực tiếp trong API đại lý.</p>
      <p>Đơn vị tiền: <strong>VND</strong>. Mã đơn là MongoDB ObjectId. Trường <code>start_count</code>/<code>remains</code> để <code>null</code> nếu chưa có dữ liệu NCC.</p>
      <p className="text-muted-foreground">Không gửi khóa trong URL query, log hoặc ảnh chụp màn hình.</p>
    </section>
  </main></MarketAppFrame>
}

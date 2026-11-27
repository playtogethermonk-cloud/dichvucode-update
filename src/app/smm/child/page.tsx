"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"

export default function ChildPanelSettings() {
  const trpc = useTRPC()
  const tenant = useQuery(trpc.smm.childPanel.queryOptions())
  const [form, setForm] = useState({ slug: "", brandName: "", accent: "neutral" as "neutral" | "indigo" | "teal", domain: "" })
  useEffect(() => { const row = tenant.data?.tenant; if (row) setForm({ slug: row.slug, brandName: row.brandName,
    domain: row.domain, accent: row.accent as typeof form.accent }) }, [tenant.data])
  const save = useMutation(trpc.smm.saveChildPanel.mutationOptions({ onSuccess: () => tenant.refetch() }))
  const verify = useMutation(trpc.smm.verifyChildDomain.mutationOptions({ onSuccess: () => tenant.refetch() }))
  const provision = useMutation(trpc.smm.provisionChildTls.mutationOptions({ onSuccess: () => void tenant.refetch() }))
  const refreshTls = useMutation(trpc.smm.refreshChildTls.mutationOptions({ onSuccess: () => void tenant.refetch() }))
  const keyInfo = useQuery({ ...trpc.smm.childCheckoutKeyInfo.queryOptions(), enabled: tenant.data?.enabled === true })
  const [ipWhitelist, setIpWhitelist] = useState("")
  const [visibleNewKey, setVisibleNewKey] = useState<string | null>(null)
  const rotate = useMutation(trpc.smm.rotateChildCheckoutKey.mutationOptions({
    onSuccess: result => { setVisibleNewKey(result.key); void keyInfo.refetch() },
  }))
  const revoke = useMutation(trpc.smm.revokeChildCheckoutKey.mutationOptions({
    onSuccess: () => { setVisibleNewKey(null); void keyInfo.refetch() },
  }))
  const row = tenant.data?.tenant
  return <main className="mx-auto max-w-3xl space-y-5 p-5">
    <h1 className="text-2xl font-semibold">Child Panel · Cấu hình thương hiệu</h1>
    <Link href="/smm" className="underline">Về danh mục SMM</Link>
    <p className="text-sm text-muted-foreground">Khai báo panel, xác minh DNS TXT, yêu cầu Cloudflare cấp TLS và quản lý khóa Checkout theo tenant. Chỉ khi domain và SSL đạt ACTIVE thì API tenant mới có thể đặt đơn. Chi phí được giữ từ ví VNHOST của chủ panel, chưa có ví con tự động cho khách hàng.</p>
    {tenant.isLoading && <p>Đang tải...</p>}
    {tenant.data?.enabled === false && <p className="rounded border p-3">Child Panel hiện đang tắt trong cấu hình hệ thống.</p>}
    {tenant.data?.enabled && <form className="grid max-w-xl gap-4 rounded-lg border p-4" onSubmit={e => { e.preventDefault(); save.mutate(form) }}>
      <label>Tên hiển thị<input required minLength={2} maxLength={80} className="mt-1 block w-full rounded border bg-background p-2" value={form.brandName} onChange={e => setForm(f => ({ ...f, brandName: e.target.value }))}/></label>
      <label>Đường dẫn panel<input required pattern="[a-z0-9-]{3,40}" className="mt-1 block w-full rounded border bg-background p-2" value={form.slug} onChange={e => setForm(f => ({ ...f, slug: e.target.value }))}/></label>
      <label>Subdomain của bạn<input required placeholder="panel.example.com" className="mt-1 block w-full rounded border bg-background p-2" value={form.domain} onChange={e => setForm(f => ({ ...f, domain: e.target.value }))}/></label>
      <label>Màu giao diện<select className="mt-1 block w-full rounded border bg-background p-2" value={form.accent} onChange={e => setForm(f => ({ ...f, accent: e.target.value as typeof form.accent }))}>
        <option value="neutral">Trung tính</option><option value="indigo">Chàm</option><option value="teal">Xanh ngọc</option>
      </select></label>
      <button type="submit" className="rounded border px-4 py-2 disabled:opacity-50" disabled={save.isPending || row?.state === "SUSPENDED"}>Lưu cấu hình panel</button>
    </form>}
    {row && <section className="space-y-2 rounded-lg border p-4">
      <h2 className="font-semibold">Xác minh tên miền: {row.state}</h2>
      <p className="text-sm">Domain: <strong>{row.domain}</strong>. DNS TXT cần tạo:</p>
      <p className="break-all rounded bg-muted p-2 font-mono text-xs">Host: {row.dnsRecord}</p>
      <p className="break-all rounded bg-muted p-2 font-mono text-xs">Value: {row.dnsValue ?? "Đã xác minh"}</p>
      {row.state === "PENDING_DOMAIN" && <button className="rounded border px-3 py-2 disabled:opacity-50" disabled={verify.isPending} onClick={() => verify.mutate()}>Kiểm tra TXT DNS</button>}
      {row.state === "VERIFIED" && <div className="space-y-2">
        <p className="text-sm">Đã chứng minh quyền quản lý DNS. Bước tiếp theo: yêu cầu Cloudflare for SaaS cấp TLS và cấu hình CNAME trỏ về đích được chỉ định. Mã chỉ gửi yêu cầu một lần, không tự gửi lại khi timeout.</p>
        <button type="button" disabled={provision.isPending} className="rounded border px-3 py-2 disabled:opacity-50" onClick={() => provision.mutate()}>Yêu cầu cấp HTTPS/TLS</button>
      </div>}
      {row.cnameTarget && <p className="break-all rounded bg-muted p-2 font-mono text-xs">CNAME cần trỏ tới: {row.cnameTarget}</p>}
      {row.state === "PROVISIONING" && <p role="alert" className="text-sm">Yêu cầu cấp TLS đang ở trạng thái chưa chắc chắn. Nếu đã gửi Cloudflare mà chưa lưu được kết quả, admin phải đối soát thủ công trước khi thử lại.</p>}
      {(row.state === "TLS_PENDING" || row.state === "ACTIVE") && <div className="space-y-2 text-sm">
        <p>Cloudflare: {row.cloudflareStatus ?? "pending"} · TLS: {row.tlsStatus ?? "pending"}. {row.state === "ACTIVE" ? "Tên miền và HTTPS đã được kiểm tra." : "Chưa được phép nhận đơn tenant."}</p>
        <button type="button" disabled={refreshTls.isPending} className="rounded border px-3 py-2 disabled:opacity-50" onClick={() => refreshTls.mutate()}>Kiểm tra DNS CNAME và chứng chỉ</button>
      </div>}
      {row.state === "SUSPENDED" && <p role="alert" className="text-sm">Tenant đã bị tạm dừng; không được đặt đơn.</p>}
    </section>}
    {row?.state === "ACTIVE" && <section className="space-y-3 rounded-lg border p-4">
      <h2 className="font-semibold">Khóa Checkout API riêng của tenant</h2>
      <p className="text-sm">Endpoint: <code>https://{row.domain}/api/child-smm/v1</code>. Hỗ trợ balance, quote, add, status; đơn thật dùng ví chủ panel. Khóa mới chỉ hiển thị một lần. Đừng đặt khóa trong trình duyệt khách hàng.</p>
      <p className="text-sm">Trạng thái khóa: {keyInfo.data?.status ?? "chưa tạo"} · tiền tố {keyInfo.data?.prefix ?? "—"}</p>
      <label className="block text-sm">IP máy chủ đại lý (một địa chỉ IPv4/IPv6 mỗi dòng)
        <textarea value={ipWhitelist} rows={3} onChange={e => setIpWhitelist(e.target.value)} placeholder="203.0.113.10" className="mt-1 block w-full rounded border bg-background p-2" />
      </label>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={rotate.isPending || !ipWhitelist.trim()} className="rounded border px-3 py-2 disabled:opacity-50" onClick={() => {
          if (window.confirm("Tạo khóa mới sẽ vô hiệu hóa khóa hiện hành. Tiếp tục?")) rotate.mutate({ ipWhitelist: ipWhitelist.split(/\r?\n/).map(x => x.trim()).filter(Boolean) })
        }}>Tạo/luân chuyển khóa</button>
        {keyInfo.data?.status === "active" && <button type="button" disabled={revoke.isPending} className="rounded border px-3 py-2 disabled:opacity-50" onClick={() => {
          if (window.confirm("Thu hồi khóa API tenant ngay bây giờ?")) revoke.mutate()
        }}>Thu hồi khóa</button>}
      </div>
      {visibleNewKey && <div role="status" className="space-y-2 rounded border border-amber-500 p-3 text-sm">
        <p>Khóa mới chỉ hiển thị ở đây. Sao chép vào trình quản lý secrets phía server, không chia sẻ qua frontend:</p>
        <code className="block break-all select-all">{visibleNewKey}</code>
        <button type="button" className="rounded border px-3 py-2" onClick={() => setVisibleNewKey(null)}>Ẩn khóa</button>
      </div>}
    </section>}
    {(save.error || verify.error || tenant.error || provision.error || refreshTls.error || keyInfo.error || rotate.error || revoke.error) && <p role="alert" className="text-destructive">{(save.error || verify.error || tenant.error || provision.error || refreshTls.error || keyInfo.error || rotate.error || revoke.error)?.message}</p>}
  </main>
}

"use client"
import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
export default function MarketplaceRiskWatchlist() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data: watchlist, isLoading, error, refetch, isFetching } = useQuery(trpc.adminMarketplaceRisk.watchlist.queryOptions())
  const { data: buyerSignals } = useQuery(trpc.adminMarketplaceRisk.buyerSignals.queryOptions())
  const { data: cases, error: caseError } = useQuery(trpc.adminMarketplaceRisk.cases.queryOptions({ status: "ALL" }))
  const [storeId, setStoreId] = useState(""), [reason, setReason] = useState(""), [priority, setPriority] = useState<"REVIEW" | "HIGH">("REVIEW")
  const [selected, setSelected] = useState(""), [resolution, setResolution] = useState(""), [notice, setNotice] = useState("")
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: trpc.adminMarketplaceRisk.cases.queryKey({ status: "ALL" }) }), qc.invalidateQueries({ queryKey: trpc.adminMarketplaceRisk.watchlist.queryKey() })]) }
  const open = useMutation(trpc.adminMarketplaceRisk.openCase.mutationOptions({ onSuccess: async () => { setReason(""); setNotice("Đã mở hồ sơ để Seller phản hồi."); await refresh() }, onError: e => setNotice(e.message) }))
  const resolve = useMutation(trpc.adminMarketplaceRisk.resolveCase.mutationOptions({ onSuccess: async () => { setResolution(""); setSelected(""); setNotice("Đã ghi quyết định và nhật ký xử lý hồ sơ."); await refresh() }, onError: e => setNotice(e.message) }))
  return <div className="mx-auto max-w-6xl space-y-5 p-3 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 className="text-2xl font-bold">Giám sát rủi ro Seller</h1>
        <p className="text-sm text-muted-foreground">Số liệu từ giao dịch thật; hồ sơ rủi ro do Admin xử lý, Seller có quyền phản hồi và kháng nghị.</p>
      </div>
      <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>Làm mới</Button>
    </div>
    <Link href="/adminPanel/marketplace/safety" className="inline-flex rounded-lg border px-3 py-2 text-sm text-primary">Trust & Safety V4.4 · Chế tài, điểm uy tín, chứng cứ</Link>
    {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Danh sách cần kiểm tra</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Điểm ưu tiên kiểm tra 0–100 tính từ đơn quá hạn, tranh chấp, hoàn tiền, báo cáo mở, bất thường giới thiệu, tốc độ đặt đơn, voucher và click quảng cáo trong 30 ngày. Điểm là tín hiệu sơ bộ, không phải xác minh gian lận hoặc điểm uy tín; không tự khóa shop hay trừ tiền.</p>
        {isLoading ? <p className="text-sm text-muted-foreground">Đang tải dữ liệu...</p> : error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : !watchlist?.length ? <p className="text-sm text-muted-foreground">Hiện không có gian hàng vượt ngưỡng cảnh báo.</p> : watchlist.map(s => <section key={s.id} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href={`/shop/${s.slug}`} className="font-semibold text-primary underline">{s.name}</Link>
            <span className="text-xs text-muted-foreground">{s.status} · Điểm ưu tiên {s.score}/100 · {s.severity === "HIGH" ? "Ưu tiên cao" : "Cần xem xét"}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
            <span>Tổng đơn: {s.total}</span>
            <span>Quá hạn: {s.overdue}</span>
            <span>Tranh chấp: {s.disputed}</span>
            <span>Hoàn tiền: {s.refunded}</span>
            <span>Báo cáo mở: {s.openReports}</span>
            <span>Giới thiệu cần xét: {s.referralAnomalies}</span>
            <span>Buyer mua dồn: {s.highVelocityBuyers}</span>
            <span>Mẫu voucher: {s.voucherPatternBuyers}</span>
          </div>
          <div className="flex flex-wrap gap-2">{s.reasons.map(r => <span key={r} className="rounded-md bg-muted px-2 py-1 text-xs">{r}</span>)}</div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <Link href="/adminPanel/marketplace/orders" className="text-primary underline">Kiểm tra đơn</Link>
            <Link href="/adminPanel/marketplace/reports" className="text-primary underline">Xem báo cáo</Link>
            <Button size="sm" variant="outline" onClick={() => { setStoreId(s.id); setPriority(s.severity === "HIGH" ? "HIGH" : "REVIEW"); setReason(`Cảnh báo cần kiểm tra: ${s.reasons.join("; ")}`) }}>Mở hồ sơ kiểm tra</Button>
          </div>
        </section>)}
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Buyer có hoạt động cần kiểm tra</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-2 text-xs text-muted-foreground">Dữ liệu chỉ dành cho Admin: số đơn trong 24h, số voucher khác nhau trong 30 ngày và tự giới thiệu. Không tự khóa tài khoản hoặc tước quyền lợi.</p>
        {!buyerSignals?.length ? <p className="text-sm text-muted-foreground">Không phát hiện tín hiệu từ các quy tắc hiện tại.</p> : <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead>
              <tr className="border-b">
                <th className="p-2">Buyer ID</th>
                <th className="p-2">Đơn / 24h</th>
                <th className="p-2">Số gian hàng</th>
                <th className="p-2">Voucher / 30 ngày</th>
                <th className="p-2">Tự giới thiệu</th>
              </tr>
            </thead>
            <tbody>{buyerSignals.map(b => <tr key={b.buyerId} className="border-b">
              <td className="p-2 font-mono">{b.buyerId}</td>
              <td className="p-2">{b.orders24h}</td>
              <td className="p-2">{b.stores24h}</td>
              <td className="p-2">{b.vouchers30d}</td>
              <td className="p-2">{b.selfReferralOrders}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Tạo hồ sơ kiểm tra gian hàng</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Chỉ Admin được lập hồ sơ; không tự động hạn chế bán hay thay đổi tiền. Người bán được thông báo và phản hồi.</p>
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); open.mutate({ storeId, priority, reason }) }}>
          <label className="block text-sm">ID gian hàng Seller<input required pattern="[a-fA-F0-9]{24}" value={storeId} onChange={e => setStoreId(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" placeholder="MongoDB Store ObjectId" />
          </label>
          <label className="block text-sm">Mức ưu tiên<select value={priority} onChange={e => setPriority(e.target.value as typeof priority)} className="mt-1 w-full rounded-lg border bg-background p-2">
            <option value="REVIEW">Cần kiểm tra</option>
            <option value="HIGH">Ưu tiên cao</option>
          </select>
          </label>
          <label className="block text-sm">Lý do<textarea required minLength={12} maxLength={2000} rows={3} value={reason} onChange={e => setReason(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
          </label>
          <Button type="submit" disabled={open.isPending || reason.trim().length < 12 || !/^[a-f0-9]{24}$/i.test(storeId)}>Mở hồ sơ và thông báo Seller</Button>
        </form>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Hồ sơ xử lý và kháng nghị</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {caseError && <p role="alert" className="text-sm text-destructive">{caseError.message}</p>}
        {!cases?.length ? <p className="text-sm text-muted-foreground">Chưa có hồ sơ rủi ro.</p> : cases.map(c => <section key={c.id} className="space-y-2 rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <strong className="break-all">Gian hàng: {c.storeId}</strong>
            <span className="text-xs text-muted-foreground">{c.priority} · {c.status} · {new Date(c.createdAt).toLocaleString("vi-VN")}</span>
          </div>
          <p className="whitespace-pre-wrap">Lý do: {c.reason}</p>{c.sellerResponse && <p className="whitespace-pre-wrap rounded-md bg-muted p-2">Phản hồi Seller: {c.sellerResponse}</p>}{c.appealText && <p className="whitespace-pre-wrap rounded-md bg-muted p-2">Kháng nghị: {c.appealText}</p>}{c.resolutionNote && <p className="whitespace-pre-wrap text-muted-foreground">Quyết định trước: {c.resolutionNote}</p>}
          {(["OPEN", "RESPONDED", "APPEALED"].includes(c.status)) && (selected === c.id ? <div className="space-y-2">
            <textarea value={resolution} onChange={e => setResolution(e.target.value)} minLength={12} maxLength={2000} rows={3} className="w-full rounded-lg border bg-background p-2" placeholder="Kết luận kèm bằng chứng/lý do" />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={resolve.isPending || resolution.trim().length < 12} onClick={() => resolve.mutate({ caseId: c.id, decision: "RESOLVED", note: resolution })}>Đã xử lý</Button>
              <Button size="sm" variant="outline" disabled={resolve.isPending || resolution.trim().length < 12} onClick={() => resolve.mutate({ caseId: c.id, decision: "DISMISSED", note: resolution })}>Bỏ cảnh báo</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected("")}>Đóng</Button>
            </div>
          </div> : <Button size="sm" variant="outline" onClick={() => { setSelected(c.id); setResolution("") }}>Xử lý hồ sơ</Button>)}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Lịch sử xử lý ({c.events.length})</summary>
            <div className="mt-2 space-y-1">{c.events.map((e: { at: Date | string; actorRole: string; action: string; message: string }, i: number) => <p key={i}>{new Date(e.at).toLocaleString("vi-VN")} · {e.actorRole}/{e.action}: {e.message}</p>)}</div>
          </details>
        </section>)}
      </CardContent>
    </Card>
  </div>
}

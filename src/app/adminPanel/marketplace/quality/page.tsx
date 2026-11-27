"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
export default function MarketplaceQualityAdmin() {
  const trpc = useTRPC(), qc = useQueryClient()
  const [category, setCategory] = useState(""), [enabled, setEnabled] = useState(true)
  const [wholesaleAllowed, setWholesale] = useState(false), [negotiationAllowed, setNegotiation] = useState(false), [milestoneAllowed, setMilestone] = useState(false)
  const [maxQuantity, setMaxQty] = useState("20"), [minWarrantyHours, setMinWarranty] = useState("0"), [maxManualHours, setMaxManual] = useState("168"), [lowStockThreshold, setLowStock] = useState("0"), [overdueAlertHours, setOverdue] = useState("24"), [notice, setNotice] = useState("")
  const { data: policies } = useQuery(trpc.adminMarketplaceV4.qualityPolicies.queryOptions())
  const { data: alerts } = useQuery(trpc.adminMarketplaceV4.qualityAlerts.queryOptions())
  const { data: activity } = useQuery(trpc.adminMarketplaceV4.activity.queryOptions())
  const ack = useMutation(trpc.adminMarketplaceV4.acknowledgeAlert.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.adminMarketplaceV4.qualityAlerts.queryKey() }), onError: e => setNotice(e.message) }))
  const save = useMutation(trpc.adminMarketplaceV4.savePolicy.mutationOptions({
    onSuccess: async () => {
      setNotice("Đã cập nhật chính sách danh mục.")
      await Promise.all([
        qc.invalidateQueries({ queryKey: trpc.adminMarketplaceV4.qualityPolicies.queryKey() }), qc.invalidateQueries({ queryKey: trpc.adminMarketplaceV4.activity.queryKey() })
      ])
    }, onError: e => setNotice(e.message)
  }))
  const field = "mt-1 w-full rounded-lg border bg-background p-2 text-sm"
  return <div className="mx-auto max-w-6xl space-y-5">
    <div>
      <h1 className="text-2xl font-bold">Chất lượng Marketplace</h1>
      <p className="text-sm text-muted-foreground">Chính sách theo danh mục và nhật ký thao tác, sử dụng Admin UI VNHost gốc. Seller không phải chờ duyệt từng sản phẩm.</p>
    </div>
    <Link href="/adminPanel/marketplace" className="text-sm text-primary underline">← Tổng quan Marketplace</Link>
    {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Chính sách danh mục</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">Các quy tắc có hiệu lực khi bật &quot;Quản trị chất lượng nâng cao&quot; trong Admin / Tính năng. Danh mục chưa có cấu hình vẫn áp dụng quy tắc Marketplace hiện tại.</p>
        <label className="block text-sm">Tên danh mục<input className={field} minLength={2} maxLength={80} value={category} onChange={e => setCategory(e.target.value)} placeholder="Chọn hoặc nhập tên danh mục thực tế" />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Số lượng mua tối đa<input className={field} type="number" min={1} max={500} value={maxQuantity} onChange={e => setMaxQty(e.target.value)} />
          </label>
          <label className="text-sm">Bảo hành tối thiểu (giờ)<input className={field} type="number" min={0} max={2160} value={minWarrantyHours} onChange={e => setMinWarranty(e.target.value)} />
          </label>
          <label className="text-sm">Thời gian giao thủ công tối đa (giờ)<input className={field} type="number" min={1} max={168} value={maxManualHours} onChange={e => setMaxManual(e.target.value)} />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Ngưỡng cảnh báo tồn kho<input className={field} type="number" min={0} max={100000} value={lowStockThreshold} onChange={e => setLowStock(e.target.value)} />
          </label>
          <label className="text-sm">Cảnh báo giao trễ sau thời hạn (giờ)<input className={field} type="number" min={1} max={720} value={overdueAlertHours} onChange={e => setOverdue(e.target.value)} />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">{[
          { title: "Cho phép bán danh mục", checked: enabled, change: setEnabled },
          { title: "Cho phép giá sỉ", checked: wholesaleAllowed, change: setWholesale },
          { title: "Cho phép thương lượng", checked: negotiationAllowed, change: setNegotiation },
          { title: "Cho phép giao dịch theo mốc", checked: milestoneAllowed, change: setMilestone },
        ].map(x => <label key={x.title} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">{x.title}<Switch checked={x.checked} onCheckedChange={x.change} />
        </label>)}</div>
        <Button disabled={save.isPending || category.trim().length < 2} onClick={() => {
          if (window.confirm(`Lưu chính sách danh mục ${category}?`))
            save.mutate({ category, enabled, wholesaleAllowed, negotiationAllowed, milestoneAllowed, maxQuantity: Number(maxQuantity), minWarrantyHours: Number(minWarrantyHours), maxManualHours: Number(maxManualHours), lowStockThreshold: Number(lowStockThreshold), overdueAlertHours: Number(overdueAlertHours) })
        }}>Lưu chính sách</Button>
        <h3 className="font-semibold">Chính sách đã lưu</h3>{!policies?.length ? <p className="text-sm text-muted-foreground">Chưa có danh mục được cấu hình.</p> : <div className="space-y-2">{policies.map(p => <button key={p.category} type="button" className="block w-full rounded-lg border p-3 text-left text-sm hover:bg-muted" onClick={() => { setCategory(p.category); setEnabled(p.enabled); setWholesale(p.wholesaleAllowed); setNegotiation(p.negotiationAllowed); setMilestone(p.milestoneAllowed); setMaxQty(String(p.maxQuantity)); setMinWarranty(String(p.minWarrantyHours)); setMaxManual(String(p.maxManualHours)); setLowStock(String(p.lowStockThreshold)); setOverdue(String(p.overdueAlertHours)) }}>
          <strong>{p.category}</strong> · {p.enabled ? "Đang cho bán" : "Tạm ngừng"} · Số lượng tối đa: {p.maxQuantity}<p className="mt-1 text-xs text-muted-foreground">Giá sỉ: {p.wholesaleAllowed ? "Có" : "Không"} · Thương lượng: {p.negotiationAllowed ? "Có" : "Không"} · Theo mốc: {p.milestoneAllowed ? "Có" : "Không"}</p>
        </button>)}</div>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Cảnh báo chất lượng cần Admin xem xét</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{!alerts?.length ? <p className="text-sm text-muted-foreground">Chưa có cảnh báo.</p> : alerts.map(a => <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
        <div>
          <p className="font-medium">{a.kind} · {a.category} · {a.status}</p>
          <p className="text-xs text-muted-foreground">{a.message}</p>
        </div>{a.status === "OPEN" && <Button size="sm" variant="outline" disabled={ack.isPending} onClick={() => ack.mutate({ id: a.id })}>Đã kiểm tra</Button>}</div>)}<p className="text-xs text-muted-foreground">Đây là cảnh báo hỗ trợ quản trị; không tự khóa gian hàng hoặc trừ tiền.</p>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Nhật ký tác vụ Marketplace 4.0</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{!activity?.length ? <p className="text-sm text-muted-foreground">Chưa có thao tác nào được ghi nhận.</p> : activity.map(a => <p className="border-b py-2 text-xs" key={a.id}>{new Date(a.createdAt).toLocaleString("vi-VN")} · {a.entityType} / {a.action} · {a.actorId}</p>)}
        <p className="text-xs text-muted-foreground">Cảnh báo không tự trừ tiền, khóa Seller hoặc bỏ qua quy trình kháng nghị.</p>
      </CardContent>
    </Card>
  </div>
}

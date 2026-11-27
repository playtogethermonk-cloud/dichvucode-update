"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketOrderChat } from "@/components/marketplace/order-chat"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function SellerOrdersPage() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data: orders, isLoading } = useQuery(trpc.marketplaceSellerProducts.myOrders.queryOptions())
  const [selected, setSelected] = useState<string | null>(null), [content, setContent] = useState(""), [error, setError] = useState("")
  const mutation = useMutation(trpc.marketplaceSellerProducts.deliverManual.mutationOptions({
    onSuccess: async () => { setSelected(null); setContent(""); setError(""); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myOrders.queryKey() }) },
    onError: e => setError(e.message)
  }))
  const deliverPart = useMutation(trpc.marketplaceSellerProducts.deliverPart.mutationOptions({ onSuccess: async (r) => { setContent(""); setError(r.complete ? "Đã giao đủ. Đang hoàn tất đối soát tiền." : `Đã giao ${r.delivered} tài nguyên. Còn ${r.remaining} tài nguyên chưa giao.`); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myOrders.queryKey() }) }, onError: e => setError(e.message) }))
  const current = orders?.find(o => o.id === selected)
  return <div className="space-y-6">
    <MarketHeading title="Đơn hàng gian hàng" subtitle="Đơn thủ công: gắn đủ số lượng tài nguyên trước khi giao. Không tự hoàn tất đơn, hoàn tiền hoặc rút doanh thu." />
    <p className="rounded-xl border bg-muted/40 p-3 text-sm">Đơn đã giao được giữ tiền theo deadline riêng (mặc định 168 giờ). Buyer xác nhận nhận hàng không đồng nghĩa Seller được rút tiền ngay.</p>
    {isLoading ? <p>Đang tải...</p> : !orders?.length ? <div className="rounded-2xl border p-8 text-sm text-muted-foreground">Chưa có đơn hàng.</div> : <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
      <div className="min-w-0 space-y-3">{orders.map(o => <button key={o.id} onClick={() => { setSelected(o.id); setContent(""); setError("") }} className={`w-full rounded-xl border bg-card p-4 text-left hover:border-primary ${o.id === selected ? "border-primary" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{o.productName}</strong>
          <span className="text-xs text-muted-foreground">{o.status}</span>
        </div>
        <p className="mt-2 text-sm">{o.quantity} sản phẩm · {money(o.total)}</p>
        <p className="mt-1 break-all text-xs text-muted-foreground">#{o.id}</p>
      </button>)}</div>
      <div className="min-w-0 rounded-2xl border bg-card p-4 sm:p-6">{!current ? <p className="text-sm text-muted-foreground">Chọn đơn để xem thông tin giao hàng.</p> : <div className="space-y-4">
        <h2 className="text-lg font-bold">{current.productName}</h2>
        <p className="text-sm">Số lượng: {current.quantity} · Đã giao: {current.deliveredQuantity}/{current.quantity} · Trạng thái: {current.status}</p>
        {current.reviewDeadlineAt && <p className="rounded-lg border bg-primary/5 p-3 text-sm">Thời hạn bảo vệ tới <strong>{new Date(current.reviewDeadlineAt).toLocaleString("vi-VN")}</strong>. Đơn đang tranh chấp không được quyết toán tự động.</p>}
        {current.receiptAcknowledgedAt && <p className="text-xs text-muted-foreground">Buyer đã xác nhận nhận hàng lúc {new Date(current.receiptAcknowledgedAt).toLocaleString("vi-VN")}; thời hạn bảo vệ không đổi.</p>}
        {current.status === "AWAITING_SELLER" && current.deliveryMode === "MANUAL" ? <>
          <label className="block text-sm font-semibold">Dữ liệu giao hàng — nhập 1 đến {current.quantity - current.deliveredQuantity} dòng<textarea rows={Math.max(5, Math.min(current.quantity + 1, 12))} className="mt-2 w-full rounded-xl border bg-background p-3 font-mono text-sm" value={content} onChange={e => setContent(e.target.value)} placeholder="Mỗi dòng là một tài nguyên được giao" />
          </label>
          <p className="text-xs text-muted-foreground">Thời hạn: {current.deadlineAt ? new Date(current.deadlineAt).toLocaleString("vi-VN") : "Không có"}</p>{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button className="w-full rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50" disabled={mutation.isPending || current.deliveredQuantity > 0 || content.split(/\r?\n/).filter(x => x.trim()).length !== current.quantity} onClick={() => {
            if (!window.confirm("Xác nhận giao tài nguyên cho khách?"))
              return
            mutation.mutate({ orderId: current.id, lines: content.split(/\r?\n/).map(x => x.trim()).filter(Boolean) })
          }}>Giao đủ một lượt</button>
          <button className="w-full rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-50" disabled={deliverPart.isPending || !content.trim() || content.split(/\r?\n/).filter(x => x.trim()).length > current.quantity - current.deliveredQuantity} onClick={() => {
            if (!window.confirm("Xác nhận bàn giao từng phần? Tiền vẫn được giữ cho tới khi giao đủ hoặc Admin đối soát."))
              return
            deliverPart.mutate({ orderId: current.id, lines: content.split(/\r?\n/).map(x => x.trim()).filter(Boolean) })
          }}>Giao từng phần (giữ tiền)</button></> : <p className="text-sm text-muted-foreground">Không có thao tác giao thủ công cho đơn này.</p>}
        <MarketOrderChat orderId={current.id} />
      </div>}</div>
    </div>}
  </div>
}

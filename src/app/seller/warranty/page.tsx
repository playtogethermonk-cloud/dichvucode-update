"use client"
import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
export default function SellerWarrantyPage() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data: cases, isLoading, error } = useQuery(trpc.marketplaceExtensions.sellerWarranties.queryOptions())
  const [selected, setSelected] = useState<string | null>(null), [goods, setGoods] = useState(""), [note, setNote] = useState(""),
    [notice, setNotice] = useState("")
  const current = cases?.find(c => c.id === selected)
  const { data: detail } = useQuery({
    ...trpc.marketplaceExtensions.warrantyDetails.queryOptions({ warrantyId: selected || "000000000000000000000000" }),
    enabled: !!selected
  })
  const deliver = useMutation(trpc.marketplaceExtensions.replaceWarranty.mutationOptions({
    onSuccess: async () => { setGoods(""); setNote(""); setNotice("Đã giao tài nguyên thay thế. Khách sẽ thấy ở phiếu bảo hành."); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.sellerWarranties.queryKey() }) },
    onError: e => setNotice(e.message),
  }))
  return <div className="space-y-6">
    <MarketHeading title="Bảo hành tài nguyên" subtitle="Tiếp nhận yêu cầu, giao tài nguyên thay thế đúng số lượng. VNHost giữ lịch sử giao hàng và chống trùng tài nguyên." />
    <Link href="/seller/dashboard" className="text-sm text-primary underline">← Trung tâm người bán</Link>
    {error && <p role="alert" className="text-destructive">{error.message}</p>}
    {isLoading ? <p className="text-sm text-muted-foreground">Đang tải bảo hành...</p> : !cases?.length ? <Card>
      <CardContent className="p-6 text-sm text-muted-foreground">Chưa có yêu cầu bảo hành.</CardContent>
    </Card> :
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,1fr)]">
        <div className="space-y-2">{cases.map(c => <button type="button" key={c.id} onClick={() => { setSelected(c.id); setNotice(""); setGoods("") }} className={`w-full rounded-lg border p-3 text-left text-sm ${selected === c.id ? "border-primary" : "border-border"}`}>
          <div className="font-medium">Đơn {c.orderId}</div>
          <p className="mt-1 text-xs text-muted-foreground">{c.status} · {new Date(c.createdAt).toLocaleString("vi-VN")}</p>
          <p className="mt-1 line-clamp-2">{c.reason}</p>
        </button>)}</div>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Xử lý yêu cầu</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!current ? <p className="text-sm text-muted-foreground">Chọn phiếu để xử lý.</p> : <>
              <p className="text-sm">Trạng thái: <strong>{current.status}</strong>
              </p>
              <p className="whitespace-pre-wrap text-sm">{current.reason}</p>
              {detail?.productName && <p className="text-sm text-muted-foreground">Sản phẩm: {detail.productName} · Số lượng: {detail.quantity}</p>}
              {current.status === "OPEN" && <form className="space-y-3" onSubmit={e => {
                e.preventDefault()
                if (!selected || !detail)
                  return
                const lines = goods.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
                if (lines.length !== detail.quantity) {
                  setNotice(`Cần đúng ${detail.quantity} tài nguyên`)
                  return
                }
                deliver.mutate({ warrantyId: selected, lines, note })
              }}>
                <label className="block text-sm">Tài nguyên thay thế, mỗi dòng một tài nguyên<textarea className="mt-2 min-h-36 w-full rounded-lg border border-input bg-background p-3 text-sm" value={goods} onChange={e => setGoods(e.target.value)} rows={5} maxLength={150000} />
                </label>
                <label className="block text-sm">Ghi chú xử lý<textarea className="mt-2 w-full rounded-lg border border-input bg-background p-3 text-sm" value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={2000} />
                </label>
                <p className="text-xs text-muted-foreground">Không nhập lại dữ liệu đã từng giao hoặc đã xuất kho. Dữ liệu thay thế được mã hóa và chỉ Buyer của đơn có thể xem.</p>
                <Button type="submit" disabled={deliver.isPending || note.trim().length < 10 || !goods.trim()}>Giao hàng thay thế</Button>
              </form>}
              {current.status === "ESCALATED" && <p className="text-sm text-muted-foreground">Đã chuyển Admin xử lý. Không tự ý giao lại hay giải ngân.</p>}
            </>}
            {notice && <p role="status" className="text-sm text-destructive">{notice}</p>}
          </CardContent>
        </Card>
      </div>}
  </div>
}

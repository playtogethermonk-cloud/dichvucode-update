"use client"
import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function AdminMarketplacePromotions() {
  const trpc = useTRPC(), qc = useQueryClient(), [notice, setNotice] = useState("")
  const { data: rates } = useQuery(trpc.adminMarketplacePromotions.rates.queryOptions())
  const { data: requests } = useQuery(trpc.adminMarketplacePromotions.requests.queryOptions())
  const { data: report } = useQuery(trpc.adminMarketplacePromotions.campaignReport.queryOptions())
  const [productPrice, setProductPrice] = useState(""), [premiumPrice, setPremiumPrice] = useState("")
  const [cpcPrice, setCpcPrice] = useState(""), [cpmPrice, setCpmPrice] = useState("")
  const [refundAmounts, setRefundAmounts] = useState<Record<string, string>>({}), [refundRefs, setRefundRefs] = useState<Record<string, string>>({}), [refundNotes, setRefundNotes] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({}), [references, setReferences] = useState<Record<string, string>>({})
  useEffect(() => {
    if (rates) {
      setProductPrice(String(rates.sponsoredDayPrice ?? ""))
      setPremiumPrice(String(rates.premiumDayPrice ?? ""))
      setCpcPrice(String(rates.cpcPrice ?? ""))
      setCpmPrice(String(rates.cpmPrice ?? ""))
    }
  }, [rates])
  const refresh = () => qc.invalidateQueries({ queryKey: trpc.adminMarketplacePromotions.requests.queryKey() })
  const update = useMutation(trpc.adminMarketplacePromotions.setRates.mutationOptions({ onSuccess: async () => { setNotice("Đã cập nhật bảng giá cho những yêu cầu phát sinh sau này."); await qc.invalidateQueries({ queryKey: trpc.adminMarketplacePromotions.rates.queryKey() }) }, onError: e => setNotice(e.message) }))
  const decide = useMutation(trpc.adminMarketplacePromotions.decide.mutationOptions({ onSuccess: async () => { setNotice("Đã lưu kết quả đối soát và quyết định của Admin."); await refresh() }, onError: e => setNotice(e.message) }))
  const refund = useMutation(trpc.adminMarketplacePromotions.decideRefund.mutationOptions({ onSuccess: async () => { setNotice("Đã ghi nhận quyết định hoàn phí thủ công; không có lệnh chuyển khoản tự động."); await refresh() }, onError: e => setNotice(e.message) }))
  return <div className="mx-auto max-w-6xl space-y-5 p-3 sm:p-6">
    <div>
      <h1 className="text-2xl font-bold">Quảng bá & gói Seller</h1>
      <p className="text-sm text-muted-foreground">Xác minh chuyển khoản và duyệt thủ công. Không tự trừ ví, không tự chuyển tiền, không cấp huy hiệu uy tín giả.</p>
    </div>
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Bảng giá đăng ký mới</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Sản phẩm tài trợ / ngày (VNĐ)<input type="number" min={1000} max={10000000} value={productPrice} onChange={e => setProductPrice(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>
        <label className="text-sm">Gói Seller nâng cao / ngày (VNĐ)<input type="number" min={1000} max={10000000} value={premiumPrice} onChange={e => setPremiumPrice(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>
        <label className="text-sm">CPC / click hợp lệ (VNĐ)<input type="number" min={10} max={50000} value={cpcPrice} onChange={e => setCpcPrice(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>
        <label className="text-sm">CPM / 1.000 hiển thị hợp lệ (VNĐ)<input type="number" min={1000} max={1000000} value={cpmPrice} onChange={e => setCpmPrice(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>
        <div className="sm:col-span-2">
          <Button disabled={update.isPending || !Number.isInteger(Number(productPrice)) || !Number.isInteger(Number(premiumPrice)) || !Number.isInteger(Number(cpcPrice)) || !Number.isInteger(Number(cpmPrice)) || Number(productPrice) < 1000 || Number(premiumPrice) < 1000 || Number(cpcPrice) < 10 || Number(cpmPrice) < 1000} onClick={() => update.mutate({ sponsoredDayPrice: Number(productPrice), premiumDayPrice: Number(premiumPrice), cpcPrice: Number(cpcPrice), cpmPrice: Number(cpmPrice) })}>Lưu bảng giá</Button>
          <p className="mt-2 text-xs text-muted-foreground">Đơn giá được chụp tại lúc Seller tạo yêu cầu. Sửa bảng giá không thay đổi số tiền các yêu cầu cũ.</p>
        </div>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Báo cáo quảng cáo theo chiến dịch</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-xs text-muted-foreground">Chỉ các hành vi tài khoản đăng nhập được ghi nhận; một lượt/người/loại/ngày. Không tính khách vãng lai. Đơn gán từ click trong 7 ngày, không có nghĩa đã quyết toán.</p>
        {!report?.length ? <p className="text-sm text-muted-foreground">Chưa có chiến dịch.</p> : <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead>
              <tr className="border-b">
                <th className="p-2">Chiến dịch</th>
                <th className="p-2">Cơ chế</th>
                <th className="p-2">Trạng thái</th>
                <th className="p-2">Ngân sách</th>
                <th className="p-2">Đã tính phí</th>
                <th className="p-2">Xem</th>
                <th className="p-2">Click</th>
                <th className="p-2">CTR</th>
                <th className="p-2">Đơn từ click</th>
                <th className="p-2">Giá trị đơn</th>
              </tr>
            </thead>
            <tbody>{report.map(r => <tr key={r.id} className="border-b">
              <td className="p-2" title={r.id}>{r.id.slice(-8)}</td>
              <td className="p-2">{r.billingMode}</td>
              <td className="p-2">{r.status}</td>
              <td className="p-2">{money(r.budget)}</td>
              <td className="p-2">{r.billingMode === "FLAT_DAY" ? "Phí theo ngày" : money(r.spent)}</td>
              <td className="p-2">{r.impressions}</td>
              <td className="p-2">{r.clicks}</td>
              <td className="p-2">{r.ctr === null ? "—" : r.ctr + "%"}</td>
              <td className="p-2">{r.attributedOrders}</td>
              <td className="p-2">{money(r.attributedValue)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Yêu cầu Seller cần kiểm tra</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">{!requests?.length ? <p className="text-sm text-muted-foreground">Chưa có yêu cầu.</p> : requests.map(r => <section key={r.id} className="space-y-2 rounded-lg border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{r.type === "SPONSORED_PRODUCT" ? "Quảng bá sản phẩm" : "Gói Seller nâng cao"} · {money(r.amount)}</strong>
          <span className="rounded-md border px-2 py-1 text-xs">{r.status}</span>
        </div>
        <p className="break-all text-xs">Shop {r.storeId} · Seller {r.sellerId} · Sản phẩm {r.productId || "Không áp dụng"}</p>
        <p className="text-xs">Thời gian {r.days} ngày · {r.billingMode === "FLAT_DAY" ? money(r.unitDayPrice) + "/ngày" : r.billingMode + " " + money(r.unitEventPrice)} · Mã Seller khai báo: <strong>{r.sellerPaymentReference}</strong>
        </p>
        {r.billingMode !== "FLAT_DAY" && <p className="text-xs">Ngân sách đã xác minh: {money(r.amount)} · Đã tính: {money(r.spentVnd)} · Còn: {money(Math.max(0, r.amount - r.spentVnd))} · {r.impressions} xem · {r.clicks} click</p>}
        {r.renewedFromId && <p className="text-xs">Gia hạn từ yêu cầu {r.renewedFromId}</p>}
        {r.refundStatus !== "NONE" && <p className="text-xs">Yêu cầu hoàn phí: {r.refundStatus} · {r.refundReason || ""} {r.refundAmount ? " · Đã hoàn: " + money(r.refundAmount) : ""}</p>}{r.adminBankReference && <p className="text-xs">Mã ngân hàng Admin xác minh: {r.adminBankReference}</p>}{r.startsAt && <p className="text-xs">Bắt đầu {new Date(r.startsAt).toLocaleString("vi-VN")} · Hết hạn {r.endsAt && new Date(r.endsAt).toLocaleString("vi-VN")}</p>}{r.status === "REQUESTED" && <div className="space-y-2 border-t pt-3">
          <p className="text-xs text-muted-foreground">Chỉ phê duyệt sau khi Admin đã kiểm tra giao dịch thực trên ngân hàng VNHost và đúng số tiền. Mã Seller khai báo không phải bằng chứng đã nhận tiền.</p>
          <input aria-label="Mã chuyển khoản đã xác minh" className="w-full rounded-lg border bg-background p-2" placeholder="Mã giao dịch ngân hàng thực đã xác minh" value={references[r.id] || ""} onChange={e => setReferences(p => ({ ...p, [r.id]: e.target.value }))} maxLength={120} />
          <textarea aria-label="Ghi chú đối soát" className="w-full rounded-lg border bg-background p-2" rows={2} placeholder="Lý do duyệt/từ chối (ít nhất 12 ký tự)" value={notes[r.id] || ""} onChange={e => setNotes(p => ({ ...p, [r.id]: e.target.value }))} maxLength={1000} />
          <div className="flex flex-wrap gap-2">
            <Button disabled={decide.isPending || (notes[r.id] || "").trim().length < 12 || (references[r.id] || "").trim().length < 6} onClick={() => {
              if (window.confirm("Tôi xác nhận ĐÃ NHẬN ĐỦ TIỀN qua ngân hàng và đối soát đúng yêu cầu này?"))
                decide.mutate({ requestId: r.id, decision: "APPROVE_PAID", adminNote: notes[r.id] || "", bankReference: references[r.id] || "" })
            }}>Đã nhận tiền — kích hoạt</Button>
            <Button variant="outline" disabled={decide.isPending || (notes[r.id] || "").trim().length < 12} onClick={() => decide.mutate({ requestId: r.id, decision: "REJECT", adminNote: notes[r.id] || "", bankReference: "" })}>Từ chối</Button>
          </div>
        </div>}
        {r.refundStatus === "REQUESTED" && <div className="space-y-2 rounded-lg border border-dashed p-3">
          <p className="text-sm font-medium">Admin giải quyết hoàn phí thủ công</p>
          <p className="text-xs text-muted-foreground">Kiểm tra chính sách và phần ngân sách chưa sử dụng. Chỉ chọn Đã hoàn tiền khi đã chuyển tiền qua ngân hàng và có mã giao dịch thật. Thao tác này dừng quyền lợi còn hiệu lực.</p>
          <input type="number" min={0} max={r.amount} placeholder="Số tiền thực hoàn (VNĐ)" value={refundAmounts[r.id] ?? ""} onChange={e => setRefundAmounts(p => ({ ...p, [r.id]: e.target.value }))} className="w-full rounded-lg border bg-background p-2" />
          <input placeholder="Mã chuyển khoản hoàn tiền" value={refundRefs[r.id] ?? ""} onChange={e => setRefundRefs(p => ({ ...p, [r.id]: e.target.value }))} className="w-full rounded-lg border bg-background p-2" />
          <textarea rows={2} minLength={12} maxLength={1000} placeholder="Ghi chú lý do đối soát/hoàn phí" value={refundNotes[r.id] ?? ""} onChange={e => setRefundNotes(p => ({ ...p, [r.id]: e.target.value }))} className="w-full rounded-lg border bg-background p-2" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={refund.isPending || (refundRefs[r.id] || "").trim().length < 6 || (refundNotes[r.id] || "").trim().length < 12 || Number(refundAmounts[r.id]) < 1} onClick={() => {
              if (window.confirm("Xác nhận đã HOÀN TIỀN ngoài hệ thống qua ngân hàng?"))
                refund.mutate({ requestId: r.id, decision: "CONFIRM_REFUNDED", amount: Number(refundAmounts[r.id]), bankReference: refundRefs[r.id] || "", note: refundNotes[r.id] || "" })
            }}>Đã hoàn tiền thực tế</Button>
            <Button size="sm" variant="outline" disabled={refund.isPending || (refundNotes[r.id] || "").trim().length < 12} onClick={() => refund.mutate({ requestId: r.id, decision: "REJECT", amount: 0, bankReference: "", note: refundNotes[r.id] || "" })}>Không chấp thuận hoàn</Button>
          </div>
        </div>}
      </section>)}</CardContent>
    </Card>
  </div>
}

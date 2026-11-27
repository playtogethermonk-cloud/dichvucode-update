"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
const statusText: Record<string, string> = {
  RENEWED: "Đã gia hạn bằng yêu cầu mới", EXHAUSTED: "Hết ngân sách",
  REQUESTED: "Chờ Admin xác minh thanh toán", ACTIVE: "Đang hoạt động", REJECTED: "Admin từ chối", CANCELLED: "Đã hủy yêu cầu", EXPIRED: "Đã hết thời hạn"
}
export default function SellerPromotions() {
  const trpc = useTRPC(), qc = useQueryClient()
  const [type, setType] = useState<"SPONSORED_PRODUCT" | "SELLER_PREMIUM">("SPONSORED_PRODUCT")
  const [billingMode, setBillingMode] = useState<"FLAT_DAY" | "CPC" | "CPM">("FLAT_DAY"), [budgetVnd, setBudgetVnd] = useState(100000),
    [dailyBudgetVnd, setDailyBudgetVnd] = useState(0), [refundNotes, setRefundNotes] = useState<Record<string, string>>({})
  const [search, setSearch] = useState("")
  const [productId, setProductId] = useState(""), [days, setDays] = useState(7), [paymentReference, setPaymentReference] = useState(""),
    [notice, setNotice] = useState("")
  const { data: flags } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: rates } = useQuery(trpc.marketplacePromotions.rates.queryOptions())
  const { data: products } = useQuery(trpc.marketplaceSellerProducts.searchActiveProducts.queryOptions({ search, deliveryMode: "ALL" }))
  const { data: requests } = useQuery(trpc.marketplacePromotions.mine.queryOptions())
  const { data: stats } = useQuery(trpc.marketplacePromotions.campaignStats.queryOptions())
  const refresh = () => qc.invalidateQueries({ queryKey: trpc.marketplacePromotions.mine.queryKey() })
  const create = useMutation(trpc.marketplacePromotions.request.mutationOptions({
    onSuccess: async (r) => {
      setNotice(`Đã gửi yêu cầu ${r.id}, số tiền cần đối soát ${money(r.amount)}. Chưa kích hoạt cho đến khi Admin kiểm tra thực tế.`)
      setPaymentReference("")
      await refresh()
    }, onError: e => setNotice(e.message)
  }))
  const refund = useMutation(trpc.marketplacePromotions.requestRefund.mutationOptions({ onSuccess: async () => { setNotice("Đã gửi đề nghị hoàn phí. Dịch vụ chỉ ngừng khi Admin đối soát và quyết định."); await refresh() }, onError: e => setNotice(e.message) }))
  const cancel = useMutation(trpc.marketplacePromotions.cancelRequest.mutationOptions({ onSuccess: async () => { setNotice("Đã hủy yêu cầu chưa duyệt; nếu đã chuyển tiền cần liên hệ Admin để đối soát."); await refresh() }, onError: e => setNotice(e.message) }))
  const rate = type === "SPONSORED_PRODUCT" ? rates?.sponsoredDayPrice : rates?.premiumDayPrice
  const unitRate = billingMode === "CPC" ? rates?.cpcPrice : rates?.cpmPrice
  const performance = type === "SPONSORED_PRODUCT" && billingMode !== "FLAT_DAY"
  return <div className="space-y-5">
    <MarketHeading title="Quảng bá sản phẩm và gói Seller" subtitle="Admin duyệt thanh toán thủ công; quảng cáo luôn có nhãn Được tài trợ. Đây không phải huy hiệu uy tín." />
    <Link href="/seller/tools" className="text-sm text-primary underline">← Công cụ gian hàng</Link>
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
    {!flags?.sellerPromotions ? <Card>
      <CardContent className="p-5 text-sm text-muted-foreground">Admin chưa mở tính năng quảng bá. Yêu cầu cũ vẫn được lưu để đối soát.</CardContent>
    </Card> : <Card>
      <CardHeader>
        <CardTitle>Đăng ký dịch vụ</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">Chọn gói, thực hiện thanh toán theo thông tin ngân hàng được VNHost xác nhận chính thức, nhập mã tham chiếu thực tế và chờ Admin đối chiếu. VNHost không tự trừ ví Seller hoặc tự công nhận đã thanh toán.</p>
        <label className="block text-sm">Dịch vụ<select className="mt-1 w-full rounded-lg border bg-background p-2" value={type} onChange={e => setType(e.target.value as typeof type)}>
          <option value="SPONSORED_PRODUCT">Đặt sản phẩm tại khu vực tài trợ (không bảo đảm lượt mua)</option>
          <option value="SELLER_PREMIUM">Gói Seller nâng cao: tối đa 5.000 sản phẩm và 100 combo (không phải chứng nhận uy tín)</option>
        </select>
        </label>
        {type === "SPONSORED_PRODUCT" && <>
          <label className="block text-sm">Tìm sản phẩm cần quảng bá<input value={search} onChange={e => setSearch(e.target.value)} maxLength={80} className="mt-1 w-full rounded-lg border bg-background p-2" placeholder="Nhập tên sản phẩm" />
          </label>
          <label className="block text-sm">Sản phẩm đang bán<select className="mt-1 w-full rounded-lg border bg-background p-2" value={productId} onChange={e => setProductId(e.target.value)}>
            <option value="">Chọn sản phẩm thật</option>{products?.filter(p => p.status === "ACTIVE").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </label></>}
        {type === "SPONSORED_PRODUCT" && <label className="block text-sm">Cách tính phí quảng cáo<select className="mt-1 w-full rounded-lg border bg-background p-2" value={billingMode} onChange={e => setBillingMode(e.target.value as typeof billingMode)}>
          <option value="FLAT_DAY">Theo ngày — phí cố định</option>
          <option value="CPC">CPC — lượt nhấp hợp lệ</option>
          <option value="CPM">CPM — 1.000 lượt hiển thị hợp lệ</option>
        </select>
        </label>}
        {performance && <label className="block text-sm">Ngân sách đã chuyển khoản (VNĐ)<input type="number" min={10000} max={100000000} step={1000} value={budgetVnd} onChange={e => setBudgetVnd(Number(e.target.value))} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>}
        {performance && <label className="block text-sm">Giới hạn chi phí mỗi ngày (VNĐ, 0 = không giới hạn riêng)<input type="number" min={0} max={budgetVnd} step={1000} value={dailyBudgetVnd} onChange={e => setDailyBudgetVnd(Number(e.target.value))} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>}
        <label className="block text-sm">Số ngày (1–30)<input type="number" min={1} max={30} value={days} onChange={e => setDays(Number(e.target.value))} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>
        <p className="text-sm font-medium">{performance ? `Đơn giá ${billingMode}: ${money(unitRate || 0)} ${billingMode === "CPC" ? "/ click hợp lệ" : "/ 1.000 lượt xem hợp lệ"} · Ngân sách nạp trước: ${money(budgetVnd)}` : `Giá niêm yết Admin: ${rate ? money(rate) : "Chưa cấu hình"}/ngày · Tổng: ${rate && Number.isInteger(days) && days >= 1 && days <= 30 ? money(rate * days) : "—"}`}</p>
        <p className="text-xs text-muted-foreground">CPC/CPM chỉ đo tài khoản đăng nhập, tối đa một lượt/người/chiến dịch/ngày. Admin phải xác minh đã nhận đủ ngân sách trước khi chiến dịch chạy. Số liệu quảng cáo không phải chứng nhận khách hàng thật và cần đối soát.</p>
        <label className="block text-sm">Mã giao dịch chuyển khoản để Admin tra soát<input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border bg-background p-2" placeholder="Mã tham chiếu do ngân hàng cấp" />
        </label>
        <Button disabled={create.isPending || !rate || !Number.isInteger(days) || days < 1 || days > 30 || paymentReference.trim().length < 6 || (performance && (!Number.isInteger(budgetVnd) || budgetVnd < 10000 || budgetVnd > (100000000) || dailyBudgetVnd < 0 || dailyBudgetVnd > budgetVnd || (dailyBudgetVnd !== 0 && dailyBudgetVnd < (unitRate || 0)))) || (type === "SPONSORED_PRODUCT" && !productId)} onClick={() => create.mutate({ type, days, paymentReference, billingMode: type === "SPONSORED_PRODUCT" ? billingMode : "FLAT_DAY", budgetVnd: performance ? budgetVnd : undefined, dailyBudgetVnd: performance && dailyBudgetVnd > 0 ? dailyBudgetVnd : undefined, productId: type === "SPONSORED_PRODUCT" ? productId : undefined })}>Gửi yêu cầu xác minh</Button>
      </CardContent>
    </Card>}
    <Card>
      <CardHeader>
        <CardTitle>Lịch sử yêu cầu</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{!requests?.length ? <p className="text-sm text-muted-foreground">Chưa có yêu cầu quảng bá.</p> : requests.map(r => <div key={r.id} className="space-y-1 rounded-lg border p-3 text-sm">
        <div className="flex flex-wrap justify-between gap-2">
          <strong>{r.type === "SPONSORED_PRODUCT" ? "Sản phẩm tài trợ" : "Gói Seller nâng cao"}</strong>
          <span>{statusText[r.status] || r.status}</span>
        </div>
        <p>{r.days} ngày · {money(r.amount)} · {r.billingMode === "FLAT_DAY" ? "Theo ngày" : r.billingMode}</p>
        {r.billingMode !== "FLAT_DAY" && <p className="text-xs">Đã tính phí: {money(r.spentVnd)} · Còn lại: {money(Math.max(0, r.amount - r.spentVnd))} · Ngày: {r.dailyBudgetVnd ? money(r.dailySpentDay === new Date().toISOString().slice(0, 10) ? r.dailySpentVnd : 0) + "/" + money(r.dailyBudgetVnd) : "Không giới hạn riêng"} · Hiển thị hợp lệ: {r.impressions} · Nhấp hợp lệ: {r.clicks}</p>}
        {r.refundStatus !== "NONE" && <p className="text-xs">Hoàn phí: {r.refundStatus} {r.refundAmount ? `· ${money(r.refundAmount)}` : ""}</p>}<p className="text-xs text-muted-foreground">Mã yêu cầu: {r.id} · <Link href={`/seller/promotions/${r.id}/receipt`} className="text-primary underline">Phiếu đối soát nội bộ</Link>
        </p>{r.startsAt && <p className="text-xs">Thời gian: {new Date(r.startsAt).toLocaleString("vi-VN")} – {r.endsAt && new Date(r.endsAt).toLocaleString("vi-VN")}</p>}{r.adminNote && <p className="text-xs text-muted-foreground">Admin: {r.adminNote}</p>}{r.status === "ACTIVE" && r.refundStatus !== "REQUESTED" && r.refundStatus !== "PAID" && <div className="space-y-2">
          <label className="block text-xs">Lý do đề nghị hoàn phí (Admin quyết định theo chính sách)<textarea className="mt-1 w-full rounded-lg border bg-background p-2" value={refundNotes[r.id] || ""} onChange={e => setRefundNotes(v => ({ ...v, [r.id]: e.target.value }))} minLength={20} maxLength={1000} />
          </label>
          <Button variant="outline" size="sm" disabled={refund.isPending || (refundNotes[r.id] || "").trim().length < 20} onClick={() => refund.mutate({ requestId: r.id, reason: refundNotes[r.id] || "" })}>Gửi yêu cầu hoàn phí</Button>
        </div>}
        {r.status === "REQUESTED" && <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => {
          if (window.confirm("Hủy yêu cầu đang chờ? Khoản đã chuyển cần liên hệ Admin đối soát riêng."))
            cancel.mutate({ requestId: r.id })
        }}>Hủy yêu cầu</Button>}</div>)}</CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Hiệu quả quảng bá và ngân sách</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Chỉ đếm hành vi xác thực được, không dùng dữ liệu mẫu. Đơn được gán từ lượt nhấp 7 ngày gần nhất; giá trị đơn không phải doanh thu đã quyết toán.</p>
        {!stats?.length ? <p className="text-sm text-muted-foreground">Chưa có dữ liệu chiến dịch.</p> : <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b">
                <th className="p-2">Chiến dịch</th>
                <th className="p-2">Trạng thái</th>
                <th className="p-2">Lượt xem</th>
                <th className="p-2">Nhấp</th>
                <th className="p-2">CTR</th>
                <th className="p-2">Đơn từ click</th>
                <th className="p-2">Giá trị đơn</th>
                <th className="p-2">Chi phí</th>
              </tr>
            </thead>
            <tbody>{stats.filter(r => r.type === "SPONSORED_PRODUCT").map(r => <tr key={r.id} className="border-b">
              <td className="p-2">{r.id.slice(-8)} · {r.billingMode}</td>
              <td className="p-2">{r.status}</td>
              <td className="p-2">{r.impressions}</td>
              <td className="p-2">{r.clicks}</td>
              <td className="p-2">{r.clickRate === null ? "—" : r.clickRate + "%"}</td>
              <td className="p-2">{r.attributedOrders}</td>
              <td className="p-2">{money(r.attributedOrderValue)}</td>
              <td className="p-2">{r.billingMode === "FLAT_DAY" ? "Trả theo kỳ" : money(r.spent)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </CardContent>
    </Card>
  </div>
}

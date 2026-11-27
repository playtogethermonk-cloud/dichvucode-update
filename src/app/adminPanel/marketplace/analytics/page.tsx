"use client"
import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function MarketplaceAnalyticsAdmin() {
  const trpc = useTRPC(), [days, setDays] = useState<7 | 30 | 90>(30)
  const { data, isLoading, error, refetch, isFetching } = useQuery(trpc.marketplaceAnalytics.adminOverview.queryOptions({ days }))
  const exportCsv = () => {
    if (!data)
      return
    const safe = (value: string | number) => { const t = String(value); const protectedText = /^[\s]*[=+@-]/.test(t) ? "'" + t : t; return '"' + protectedText.replace(/"/g, '""') + '"' }
    const rows = [
      ["store_id", "gian_hang", "loai", "luot_xem", "them_gio", "bat_dau_mua", "don_dat", "don_hoan_tat", "don_hoan_tien", "gia_tri_don",
        "tien_hoan", "chi_phi_quang_cao", "click_quang_cao", "don_tu_quang_cao"],
      ...data.stores.map(r => [r.storeId, r.name, r.type, r.views, r.cartAdds, r.checkoutStarts, r.placed, r.completed, r.refunded,
      r.orderValue, r.refundAmount, r.adCost, r.adClicks, r.attributedOrders]),
    ]
    const csv = "\uFEFF" + rows.map(row => row.map(v => safe(v)).join(",")).join("\r\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `marketplace-analytics-${days}d.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <div className="mx-auto max-w-7xl space-y-5 p-3 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">Phân tích Marketplace</h1>
        <p className="text-sm text-muted-foreground">Dữ liệu đơn, hành vi mua và quảng cáo thật. Không chứa demo; số liệu từ người dùng đã đăng nhập.</p>
      </div>
      <div className="flex items-center gap-2">
        <select aria-label="Chọn khoảng thời gian" className="rounded-lg border bg-background p-2 text-sm" value={days} onChange={e => setDays(Number(e.target.value) as 7 | 30 | 90)}>
          <option value={7}>7 ngày</option>
          <option value={30}>30 ngày</option>
          <option value={90}>90 ngày</option>
        </select>
        <Button variant="outline" disabled={!data} onClick={exportCsv}>Xuất CSV</Button>
        <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>Làm mới</Button>
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    {isLoading ? <p className="text-sm text-muted-foreground">Đang truy vấn số liệu...</p> : data && <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
        ["Lượt xem đăng nhập", data.totals.views.toLocaleString("vi-VN")],
        ["Thêm giỏ", data.totals.cartAdds.toLocaleString("vi-VN")],
        ["Bắt đầu mua", data.totals.checkoutStarts.toLocaleString("vi-VN")],
        ["Đơn đã đặt", data.totals.placed.toLocaleString("vi-VN")],
        ["Đơn hoàn tất", data.totals.completed.toLocaleString("vi-VN")],
        ["Đơn hoàn tiền", data.totals.refunded.toLocaleString("vi-VN")],
        ["Tổng giá trị đơn đặt", money(data.totals.orderValue)],
        ["Đã hoàn ghi nhận", money(data.totals.refundAmount)],
        ["CPC/CPM đã ghi nhận", money(data.totals.adCost)],
        ["Đơn gán từ quảng cáo", data.totals.attributedOrders.toLocaleString("vi-VN")],
      ].map(([label, value]) => <Card key={label}>
        <CardContent className="p-4">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-2 break-words text-xl font-bold">{value}</p>
        </CardContent>
      </Card>)}</div>
      <Card>
        <CardHeader>
          <CardTitle>Hiệu quả từng gian hàng</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-3 text-xs text-muted-foreground">Tổng hợp tối đa 300 gian hàng theo giá trị đơn. Đơn đặt không đồng nghĩa doanh thu đã quyết toán. Phễu không theo dõi khách vãng lai và không phản ánh chính xác một phiên truy cập. Giá trị quảng cáo là chi phí ghi nhận, cần Admin đối soát.</p>
          {data.stores.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có dữ liệu phát sinh trong kỳ.</p> : <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-xs">
              <thead>
                <tr className="border-b">
                  <th className="p-2">Gian hàng</th>
                  <th className="p-2">Xem</th>
                  <th className="p-2">Thêm giỏ</th>
                  <th className="p-2">Bắt đầu mua</th>
                  <th className="p-2">Đơn đặt</th>
                  <th className="p-2">Hoàn tất</th>
                  <th className="p-2">Hoàn tiền</th>
                  <th className="p-2">Giá trị đơn</th>
                  <th className="p-2">Chi phí quảng cáo</th>
                  <th className="p-2">Click quảng cáo</th>
                  <th className="p-2">Đơn từ quảng cáo</th>
                </tr>
              </thead>
              <tbody>{data.stores.map(s => <tr key={s.storeId} className="border-b">
                <td className="p-2">
                  <Link href={`/shop/${s.slug}`} className="font-medium text-primary underline">{s.name}</Link>
                  <p className="text-muted-foreground">{s.type}</p>
                </td>
                <td className="p-2">{s.views}</td>
                <td className="p-2">{s.cartAdds}</td>
                <td className="p-2">{s.checkoutStarts}</td>
                <td className="p-2">{s.placed}</td>
                <td className="p-2">{s.completed}</td>
                <td className="p-2">{s.refunded}</td>
                <td className="p-2">{money(s.orderValue)}</td>
                <td className="p-2">{money(s.adCost)}</td>
                <td className="p-2">{s.adClicks}</td>
                <td className="p-2">{s.attributedOrders}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </CardContent>
      </Card>
    </>}
    <Link href="/adminPanel/marketplace/risk" className="inline-block text-sm text-primary underline">Giám sát các tín hiệu bất thường →</Link>
  </div>
}

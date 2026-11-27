"use client"
import Link from "next/link"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function MarketplaceSellerAnalytics() {
  const trpc = useTRPC(), [days, setDays] = useState<7 | 30 | 90>(30)
  const { data, isLoading, error } = useQuery(trpc.marketplaceAnalytics.sellerProductAnalytics.queryOptions({ days }))
  return <div className="space-y-5">
    <MarketHeading title="Thống kê sản phẩm gian hàng" subtitle="Phễu mua hàng từ dữ liệu thực, không dùng thống kê demo." />
    <Link className="text-sm text-primary underline" href="/seller/tools">← Công cụ gian hàng</Link>
    <label className="block text-sm">Khoảng thời gian<select className="ml-2 rounded-lg border bg-background p-2" value={days} onChange={e => setDays(Number(e.target.value) as 7 | 30 | 90)}>
      <option value={7}>7 ngày</option>
      <option value={30}>30 ngày</option>
      <option value={90}>90 ngày</option>
    </select>
    </label>
    <Card>
      <CardHeader>
        <CardTitle>Hiệu quả sản phẩm</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-xs text-muted-foreground">Lượt xem và hành vi giỏ hàng chỉ tính tài khoản đăng nhập, tối đa 1 lượt/người/sản phẩm/loại/ngày. Số đơn đặt là số đơn phát sinh, tỷ lệ đặt/xem mang tính tham khảo chứ không phải phễu theo phiên. Giá trị hoàn tất chưa trừ phí và chưa bù hoàn tiền.</p>
        {isLoading ? <p className="text-sm text-muted-foreground">Đang tải...</p> : error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : !data?.length ? <p className="text-sm text-muted-foreground">Chưa có lượt xem hoặc đơn hoàn tất trong 30 ngày.</p> : <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-2">Sản phẩm</th>
                <th className="p-2">Lượt xem (đăng nhập)</th>
                <th className="p-2">Thêm giỏ</th>
                <th className="p-2">Bắt đầu mua</th>
                <th className="p-2">Đơn đặt</th>
                <th className="p-2">Tỷ lệ tham khảo</th>
                <th className="p-2">Đơn hoàn tất</th>
                <th className="p-2">SL đã bán</th>
                <th className="p-2">Giá trị đơn</th>
              </tr>
            </thead>
            <tbody>{data.map(r => <tr key={r.id} className="border-b">
              <td className="p-2">{r.name}</td>
              <td className="p-2">{r.authenticatedViews}</td>
              <td className="p-2">{r.cartAdds}</td>
              <td className="p-2">{r.checkoutStarts}</td>
              <td className="p-2">{r.placedOrders}</td>
              <td className="p-2">{r.indicativeOrderRate === null ? "—" : r.indicativeOrderRate + "%"}</td>
              <td className="p-2">{r.completedOrders}</td>
              <td className="p-2">{r.soldUnits}</td>
              <td className="p-2">{money(r.revenue)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </CardContent>
    </Card>
  </div>
}

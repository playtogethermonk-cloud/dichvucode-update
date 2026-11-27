"use client"
import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
export default function SellerVouchersPage() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data: flags } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: vouchers, isLoading } = useQuery(trpc.marketplaceVouchers.myVouchers.queryOptions())
  const [code, setCode] = useState(""), [percent, setPercent] = useState("10")
  const [minSubtotal, setMinSubtotal] = useState("100000"), [maxUses, setMaxUses] = useState("100")
  const [startsAt, setStartsAt] = useState(""), [endsAt, setEndsAt] = useState("")
  const [notice, setNotice] = useState("")
  const refresh = () => qc.invalidateQueries({ queryKey: trpc.marketplaceVouchers.myVouchers.queryKey() })
  const create = useMutation(trpc.marketplaceVouchers.create.mutationOptions({
    onSuccess: async () => {
      setNotice("Đã tạo voucher. Khách có thể nhập mã ở giỏ hàng.")
      setCode("")
      await refresh()
    }, onError: e => setNotice(e.message)
  }))
  const toggle = useMutation(trpc.marketplaceVouchers.setActive.mutationOptions({ onSuccess: refresh, onError: e => setNotice(e.message) }))
  const cls = "mt-1 block w-full rounded-lg border bg-background p-2 text-sm"
  return <div className="space-y-5">
    <MarketHeading title="Voucher gian hàng" subtitle="Voucher riêng cho hàng Seller, giảm giá được tính lại trong checkout VNHost." />
    <Link href="/seller/tools" className="text-sm text-primary underline">← Công cụ gian hàng</Link>
    {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
    {!flags?.sellerVouchers && <p role="alert" className="rounded-lg border p-3 text-sm text-muted-foreground">Admin chưa mở chức năng voucher. Các mã cũ vẫn được lưu, nhưng không thể áp dụng khi thanh toán.</p>}
    <Card>
      <CardHeader>
        <CardTitle>Tạo mã giảm giá</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={e => {
          e.preventDefault()
          create.mutate({
            code, percent: Number(percent), minSubtotal: Number(minSubtotal), maxUses: Number(maxUses),
            startsAt: new Date(startsAt), endsAt: new Date(endsAt)
          })
        }} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Mã giảm giá (A-Z, 0-9, _ hoặc -)<input className={cls} required pattern="[a-zA-Z0-9_-]{4,24}" maxLength={24} value={code} onChange={e => setCode(e.target.value.toUpperCase())} />
          </label>
          <label className="text-sm">Giảm (%)<input className={cls} type="number" required min={1} max={80} value={percent} onChange={e => setPercent(e.target.value)} />
          </label>
          <label className="text-sm">Giá trị đơn tối thiểu trong shop (VNĐ)<input className={cls} type="number" required min={1000} step={1} value={minSubtotal} onChange={e => setMinSubtotal(e.target.value)} />
          </label>
          <label className="text-sm">Số lượt dùng tối đa (mỗi Buyer 1 lần)<input className={cls} type="number" required min={1} max={100000} value={maxUses} onChange={e => setMaxUses(e.target.value)} />
          </label>
          <label className="text-sm">Bắt đầu<input className={cls} type="datetime-local" required value={startsAt} onChange={e => setStartsAt(e.target.value)} />
          </label>
          <label className="text-sm">Kết thúc (tối đa 90 ngày)<input className={cls} type="datetime-local" required value={endsAt} onChange={e => setEndsAt(e.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-2">Mã chỉ giảm giá các sản phẩm thuộc gian hàng của bạn, không áp dụng cho VNHost Official/API. Mỗi giỏ hàng được nhập một mã.</p>
          <Button type="submit" disabled={!flags?.sellerVouchers || create.isPending}>Tạo voucher</Button>
        </form>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Mã đã tạo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? <p className="text-sm text-muted-foreground">Đang tải...</p> : !vouchers?.length ? <p className="text-sm text-muted-foreground">Chưa có voucher nào.</p> : vouchers.map(v => <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
          <div>
            <strong>{v.code} · -{v.percent}%</strong>
            <p className="text-xs text-muted-foreground">Đã dùng {v.usedCount}/{v.maxUses}; Đơn tối thiểu {v.minSubtotal.toLocaleString("vi-VN")}đ</p>
            <p className="text-xs text-muted-foreground">{new Date(v.startsAt).toLocaleString("vi-VN")} – {new Date(v.endsAt).toLocaleString("vi-VN")}</p>
          </div>
          <Button size="sm" variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate({ voucherId: v.id, active: !v.active })}>{v.active ? "Tạm tắt" : "Bật lại"}</Button>
        </div>)}
      </CardContent>
    </Card>
  </div>
}

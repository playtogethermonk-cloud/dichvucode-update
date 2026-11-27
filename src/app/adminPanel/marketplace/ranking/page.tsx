"use client"
import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
export default function MarketplaceRankingAdmin() {
  const trpc = useTRPC(), qc = useQueryClient(), [min, setMin] = useState("10000"), [age, setAge] = useState("7"), [notice, setNotice] = useState("")
  const { data } = useQuery(trpc.adminMarketplaceRanking.settings.queryOptions())
  useEffect(() => {
    if (data) {
      setMin(String(data.minimumOrderVnd))
      setAge(String(data.minimumBuyerAgeDays))
    }
  }, [data])
  const save = useMutation(trpc.adminMarketplaceRanking.save.mutationOptions({
    onSuccess: () => { setNotice("Đã lưu điều kiện xếp hạng."); qc.invalidateQueries({ queryKey: trpc.adminMarketplaceRanking.settings.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  const rebuild = useMutation(trpc.adminMarketplaceRanking.rebuild.mutationOptions({ onSuccess: r => { setNotice(`Đã làm mới điểm xếp hạng cho ${r.products} sản phẩm từ giao dịch hợp lệ.`); qc.invalidateQueries({ queryKey: trpc.adminMarketplaceRanking.settings.queryKey() }) }, onError: e => setNotice(e.message) }))
  return <div className="mx-auto max-w-3xl space-y-5">
    <h1 className="text-2xl font-bold">Xếp hạng sản phẩm Marketplace</h1>
    <Card>
      <CardHeader>
        <CardTitle>Điều kiện tính giao dịch hợp lệ</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">Chỉ tính đơn hoàn tất trong 90 ngày, không tự mua, không thuộc Buyer bị khóa. Mỗi Buyer được giới hạn đóng góp tối đa 5 đơn cho một sản phẩm. Không dùng quảng cáo để đẩy thứ hạng tự nhiên.</p>
        <label className="block text-sm">Đơn hàng tối thiểu (VND)<input type="number" className="mt-1 w-full rounded-lg border bg-background p-3" min={1000} max={100000000} value={min} onChange={e => setMin(e.target.value)} />
        </label>
        <label className="block text-sm">Tuổi tài khoản tối thiểu tại thời điểm mua (ngày)<input type="number" className="mt-1 w-full rounded-lg border bg-background p-3" min={0} max={90} value={age} onChange={e => setAge(e.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">Dữ liệu đơn Marketplace hiện dùng VND; không đưa cấu hình đa tiền tệ giả. Khi hỗ trợ thêm tiền tệ, mỗi loại cần quy đổi/giới hạn riêng.</p>{data?.lastBuiltAt && <p className="text-xs text-muted-foreground">Lần cập nhật gần nhất: {new Date(data.lastBuiltAt).toLocaleString("vi-VN")}</p>}<div className="flex flex-wrap gap-2">
          <Button disabled={save.isPending} onClick={() => save.mutate({ minimumOrderVnd: Number(min), minimumBuyerAgeDays: Number(age) })}>Lưu điều kiện</Button>
          <Button disabled={rebuild.isPending} variant="outline" onClick={() => rebuild.mutate()}>Tính lại thứ hạng từ đơn thật</Button>
        </div>{notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}</CardContent>
    </Card>
  </div>
}

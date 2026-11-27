"use client"
import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import type { MarketplaceFlags } from "@/features/marketplace/visibility"
const options: {
  key: keyof MarketplaceFlags
  title: string
  description: string
}[] = [
    { key: "marketplaceEnabled", title: "Bật Marketplace MMO", description: "Dừng tiếp nhận đơn mới từ cả hai kênh; vẫn cho phép xử lý đơn cũ, khiếu nại và rút tiền." },
    { key: "officialSalesEnabled", title: "Mua tài nguyên VNHost", description: "Hiển thị hàng chính thức và tiếp nhận đơn Official mới." },
    { key: "sellerDiscoveryEnabled", title: "Khám phá gian hàng Seller", description: "Hiển thị danh sách và trang công khai của các gian hàng Seller." },
    { key: "sellerSalesEnabled", title: "Cho phép Seller bán hàng", description: "Bật hoặc tạm dừng đặt đơn mới của Seller; đơn đã mua tiếp tục được giao." },
    { key: "sellerRegistrationEnabled", title: "Mở đăng ký Seller", description: "Cho phép nộp hồ sơ mới. Hồ sơ đã gửi vẫn được tra cứu và xử lý." },
    { key: "adminApiPurchasesEnabled", title: "Cho phép bán sản phẩm API của VNHost", description: "Chỉ tác động đến đơn API mới thuộc gian hàng hệ thống; việc đối soát đơn cũ vẫn tiếp tục." },
    { key: "showPurchaseHistoryMenu", title: "Hiển thị Lịch sử mua trong menu", description: "Chỉ điều khiển menu. Khách vẫn có thể truy cập đơn và tài nguyên đã mua qua URL." },
  ]
export default function MarketplaceSettingsPage() {
  const trpc = useTRPC()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery(trpc.adminMarketplaceConfig.get.queryOptions())
  const { data: audits } = useQuery(trpc.adminMarketplaceConfig.audit.queryOptions())
  const [draft, setDraft] = useState<MarketplaceFlags | null>(null)
  const [message, setMessage] = useState("")
  useEffect(() => {
    if (data)
      setDraft(data)
  }, [data])
  const save = useMutation(trpc.adminMarketplaceConfig.update.mutationOptions({
    onSuccess: async () => {
      setMessage("Đã lưu cấu hình Marketplace.")
      await Promise.all([
        qc.invalidateQueries({ queryKey: trpc.adminMarketplaceConfig.get.queryKey() }),
        qc.invalidateQueries({ queryKey: trpc.adminMarketplaceConfig.audit.queryKey() }),
        qc.invalidateQueries({ queryKey: trpc.marketplaceConfig.public.queryKey() }),
      ])
    },
    onError: err => setMessage(err.message),
  }))
  return <div className="mx-auto max-w-5xl space-y-6 p-3 sm:p-6">
    <div><h1 className="text-2xl font-bold tracking-tight">Cấu hình Marketplace MMO</h1>
      <p className="mt-1 text-sm text-muted-foreground">Bật/tắt từng kênh kinh doanh bằng dữ liệu MongoDB; không cần chỉnh .env hoặc build lại.</p></div>
    <Card><CardHeader><CardTitle>Hiển thị và tiếp nhận đơn hàng</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {isLoading ? <p className="text-sm text-muted-foreground">Đang tải cấu hình...</p> : error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : draft && options.map(option => {
          const disabled = option.key !== "marketplaceEnabled" && option.key !== "showPurchaseHistoryMenu" && !draft.marketplaceEnabled
          return <label key={option.key} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 sm:p-4">
            <span className="min-w-0 flex-1"><strong className="text-sm">{option.title}</strong><span className="mt-1 block text-xs leading-5 text-muted-foreground">{option.description}</span></span>
            <Switch aria-label={option.title} checked={draft[option.key]} disabled={disabled} onCheckedChange={checked => setDraft(s => s ? { ...s, [option.key]: checked } : s)} />
          </label>
        })}
        <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">Tắt một kênh sẽ ngăn đơn mới ở backend, không xóa sản phẩm và không ngừng worker xử lý các đơn đã thanh toán.</div>
        {message && <p role="status" className="text-sm">{message}</p>}
        <Button disabled={!draft || save.isPending || JSON.stringify(draft) === JSON.stringify(data)} onClick={() => {
          if (!draft)
            return
          setMessage("")
          if (window.confirm("Lưu thay đổi? Các kênh bị tắt sẽ dừng nhận đơn mới ngay."))
            save.mutate(draft)
        }}>{save.isPending ? "Đang lưu..." : "Lưu cấu hình"}</Button>
      </CardContent>
    </Card>
    <Card><CardHeader><CardTitle>Nhật ký thay đổi gần đây</CardTitle></CardHeader><CardContent>
      {!audits?.length ? <p className="text-sm text-muted-foreground">Chưa có lần thay đổi nào được ghi nhận.</p> :
        <div className="space-y-3">{audits.map(row => <div key={row.id} className="rounded-lg border border-border p-3 text-sm">
          <p className="font-medium">{new Date(row.changedAt).toLocaleString("vi-VN")} · Admin {row.adminId}</p>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">{options.filter(x => row.previous[x.key] !== row.next[x.key]).map(x => <li key={x.key}>{x.title}: {row.previous[x.key] ? "Bật" : "Tắt"} → {row.next[x.key] ? "Bật" : "Tắt"}</li>)}</ul>
        </div>)}</div>}
    </CardContent></Card>
  </div>
}

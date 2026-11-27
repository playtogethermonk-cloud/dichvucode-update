"use client"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery, useMutation } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export function MarketStoreBundles({ storeId }: {
  storeId: string
}) {
  const trpc = useTRPC(), router = useRouter(), [notice, setNotice] = useState("")
  const { data } = useQuery(trpc.marketplaceBundles.storeBundles.queryOptions({ storeId }))
  const keys = useRef<Record<string, string>>({})
  const buy = useMutation({ ...trpc.marketplaceBundles.buy.mutationOptions(),  onSuccess: r => { keys.current = {}; router.push(`/customer/orders?cart=${encodeURIComponent(r.groupId)}`) }, onError: e => setNotice(e.message)  })
  if (!data?.length)
    return null
  return <section className="space-y-3">
    <h2 className="text-xl font-bold">Combo sản phẩm của gian hàng</h2>
    <p className="text-xs text-muted-foreground">Giá và ưu đãi hiển thị từ sản phẩm thật. Khi mua, checkout tính lại từng sản phẩm, giữ kho và tiền trong transaction.</p>
    {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
    <div className="grid gap-3 sm:grid-cols-2">{data.map(bundle => <Card key={bundle.id}>
      <CardHeader>
        <CardTitle className="text-base">{bundle.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{bundle.description}</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">{bundle.items.map(item => <li key={item.id}>{item.name} — {money(item.price)}</li>)}</ul>
        <p className="font-bold">Tổng thanh toán: {money(bundle.total)}</p>{bundle.discountPercent > 0 && <p className="text-xs text-muted-foreground">
          <s>{money(bundle.originalTotal)}</s> · Giảm {bundle.discountPercent}% từng sản phẩm · Còn {bundle.remaining} lượt ưu đãi · Mỗi Buyer 1 lượt</p>}<Button disabled={!bundle.available || buy.isPending} onClick={() => {
            if (!window.confirm(`Mua ${bundle.items.length} sản phẩm với tổng giá hiện tại ${money(bundle.total)}? Giá cuối kiểm tra lại tại thanh toán.`))
              return
            keys.current[bundle.id] ||= crypto.randomUUID()
            buy.mutate({ bundleId: bundle.id, idempotencyKey: keys.current[bundle.id] })
          }}>{bundle.available ? "Mua combo qua ví VNHost" : "Combo tạm hết hàng"}</Button>
      </CardContent>
    </Card>)}</div>
  </section>
}

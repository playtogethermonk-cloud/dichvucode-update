"use client"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useQuery, useMutation } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export function OfficialFlashCampaigns() {
  const trpc = useTRPC(), router = useRouter(), [notice, setNotice] = useState("")
  const { data } = useQuery(trpc.marketplaceFlash.public.queryOptions())
  const keys = useRef<Record<string, string>>({})
  const buy = useMutation({ ...trpc.marketplaceFlash.buy.mutationOptions(),  onSuccess: r => { keys.current = {}; router.push(`/customer/orders?cart=${encodeURIComponent(r.groupId)}`) }, onError: e => setNotice(e.message)  })
  if (!data?.length)
    return null
  return <section className="space-y-4">
    <h2 className="text-xl font-bold">Chiến dịch Flash Sale VNHost</h2>
    <p className="text-xs text-muted-foreground">Ưu đãi thật, hạn mức theo chiến dịch và theo tài khoản; checkout kiểm tra lại tồn kho, giá và ngân sách.</p>{notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{data.map(c => <Card key={c.id}>
      <CardHeader>
        <CardTitle className="text-base">{c.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <Link href={`/marketplace/product/${c.slug}`} className="block text-sm text-primary hover:underline">{c.name}</Link>
        <div>
          <strong className="text-lg text-primary">{money(c.price)}</strong> <s className="text-sm text-muted-foreground">{money(c.regularPrice)}</s>
        </div>
        <p className="text-xs text-muted-foreground">Còn tối đa {c.limitUnits - c.usedUnits} suất theo chiến dịch; mỗi Buyer {c.perBuyerLimit} · Kết thúc {new Date(c.endsAt).toLocaleString("vi-VN")}</p>
        <Button disabled={buy.isPending} onClick={() => {
          if (!window.confirm(`Thanh toán Flash Sale ${money(c.price)} bằng ví VNHost? Giá và quota sẽ kiểm tra lại.`))
            return
          keys.current[c.id] ||= crypto.randomUUID()
          buy.mutate({ campaignId: c.id, quantity: 1, idempotencyKey: keys.current[c.id] })
        }}>Mua Flash Sale</Button>
      </CardContent>
    </Card>)}</div>
  </section>
}

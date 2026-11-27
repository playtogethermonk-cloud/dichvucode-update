"use client"
import { useState, useEffect } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketAppFrame } from "@/components/marketplace/market-app-frame"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
export default function ReviewPrivacy() {
  const trpc = useTRPC(), { data } = useQuery(trpc.marketplaceStorefront.myReviewPrivacy.queryOptions()), [privacy, setPrivacy] = useState<"NAME" | "ANONYMOUS">("NAME"), [cover, setCover] = useState(""), [notice, setNotice] = useState("")
  useEffect(() => {
    if (data) {
      setPrivacy(data.reviewPrivacy as typeof privacy)
      setCover(data.publicCoverUrl)
    }
  }, [data])
  const save = useMutation(trpc.marketplaceStorefront.setReviewPrivacy.mutationOptions({ onSuccess: () => setNotice("Đã cập nhật cách hiển thị công khai."), onError: e => setNotice(e.message) }))
  return <MarketAppFrame>
    <Card>
      <CardContent className="max-w-2xl space-y-5 p-5">
        <h1 className="text-xl font-semibold">Quyền riêng tư đánh giá</h1>
        <p className="text-sm text-muted-foreground">Quyết định tên và avatar có được hiển thị với đánh giá công khai trên Marketplace hay không. Không công khai email, số điện thoại, số dư hoặc danh sách đơn.</p>
        <label className="block space-y-2 text-sm font-medium">Danh tính khi đánh giá<select className="w-full rounded-md border bg-background p-3" value={privacy} onChange={e => setPrivacy(e.target.value as typeof privacy)}>
          <option value="NAME">Tên hiển thị và avatar</option>
          <option value="ANONYMOUS">Ẩn danh</option>
        </select>
        </label>
        <label className="block space-y-2 text-sm font-medium">Ảnh bìa profile công khai (HTTPS hoặc URL ảnh VNHost)<input className="w-full rounded-md border bg-background p-3" maxLength={1024} value={cover} onChange={e => setCover(e.target.value)} />
        </label>{notice && <p role="status" className="text-sm">{notice}</p>}<Button disabled={save.isPending} onClick={() => save.mutate({ reviewPrivacy: privacy, publicCoverUrl: cover })}>Lưu quyền riêng tư</Button>
      </CardContent>
    </Card>
  </MarketAppFrame>
}

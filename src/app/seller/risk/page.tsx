"use client"
import { useClockNow } from "@/hooks/use-clock-now"
import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
export default function SellerRiskCasesPage() {
  const now = useClockNow()

  const trpc = useTRPC(), qc = useQueryClient()
  const { data, error, isLoading } = useQuery(trpc.sellerMarketplaceRisk.myCases.queryOptions())
  const [selected, setSelected] = useState(""), [body, setBody] = useState(""), [notice, setNotice] = useState("")
  const refresh = () => qc.invalidateQueries({ queryKey: trpc.sellerMarketplaceRisk.myCases.queryKey() })
  const respond = useMutation(trpc.sellerMarketplaceRisk.respondCase.mutationOptions({
    onSuccess: async () => { setNotice("Đã gửi phản hồi cho Admin."); setSelected(""); setBody(""); await refresh() },
    onError: e => setNotice(e.message)
  }))
  const appeal = useMutation(trpc.sellerMarketplaceRisk.appealCase.mutationOptions({
    onSuccess: async () => { setNotice("Kháng nghị đã gửi. Admin sẽ xem xét lại."); setSelected(""); setBody(""); await refresh() },
    onError: e => setNotice(e.message)
  }))
  return <div className="space-y-5">
    <MarketHeading title="Hồ sơ kiểm tra gian hàng" subtitle="Theo dõi cảnh báo của Admin, gửi giải trình và kháng nghị trong 7 ngày sau kết luận. Các hồ sơ này không tự trừ tiền hoặc tự khóa shop." />
    <Link href="/seller/trust" className="mr-4 text-sm text-primary underline">Điểm uy tín và quyết định xử phạt</Link>
    <Link href="/seller/tools" className="text-sm text-primary underline">← Công cụ gian hàng</Link>
    {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Hồ sơ rủi ro và giải trình</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? <p className="text-sm text-muted-foreground">Đang tải hồ sơ...</p> : !data?.length ? <p className="text-sm text-muted-foreground">Bạn chưa có hồ sơ kiểm tra nào.</p> : data.map(c => {
          const mayRespond = c.status === "OPEN", mayAppeal = (["RESOLVED",
            "DISMISSED"].includes(c.status)) && !c.appealText && c.resolvedAt && now - new Date(c.resolvedAt).getTime() < 7 * 86400000
          const active = mayRespond || mayAppeal
          return <section key={c.id} className="space-y-3 rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <strong>{c.priority === "HIGH" ? "Ưu tiên cao" : "Cần kiểm tra"}</strong>
              <span className="text-xs text-muted-foreground">{c.status} · {new Date(c.createdAt).toLocaleString("vi-VN")}</span>
            </div>
            <p className="whitespace-pre-wrap">Vấn đề: {c.reason}</p>
            {c.sellerResponse && <p className="whitespace-pre-wrap rounded-md bg-muted p-2">Giải trình: {c.sellerResponse}</p>}
            {c.resolutionNote && <p className="whitespace-pre-wrap rounded-md bg-muted p-2">Kết luận Admin: {c.resolutionNote}</p>}
            {c.appealText && <p className="whitespace-pre-wrap">Kháng nghị đã gửi: {c.appealText}</p>}
            {active && (selected === c.id ? <div className="space-y-2">
              <textarea minLength={12} maxLength={2000} rows={3} value={body} onChange={e => setBody(e.target.value)} className="w-full rounded-lg border bg-background p-2" placeholder="Nêu rõ giải trình và thông tin đối chiếu" />
              <div className="flex gap-2">
                <Button disabled={body.trim().length < 12 || respond.isPending || appeal.isPending} onClick={() => mayRespond ? respond.mutate({
                  caseId: c.id,
                  response: body
                }) : appeal.mutate({
                  caseId: c.id,
                  appeal: body
                })}>{mayRespond ? "Gửi giải trình" : "Gửi kháng nghị"}</Button>
                <Button variant="outline" onClick={() => setSelected("")}>Hủy</Button>
              </div>
            </div> : <Button size="sm" variant="outline" onClick={() => { setBody(""); setSelected(c.id) }}>{mayRespond ? "Giải trình" : "Kháng nghị"}</Button>)}
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">Nhật ký xử lý</summary>
              <div className="mt-2 space-y-1">{c.events.map((e: { at: Date | string; actorRole: string; action: string; message: string },
                i: number) => <p key={i}>{new Date(e.at).toLocaleString("vi-VN")} · {e.actorRole}/{e.action}: {e.message}</p>)}</div>
            </details>
          </section>
        })}
      </CardContent>
    </Card>
  </div>
}

"use client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, type MouseEvent } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
/** Always separate sponsored placements from organic search; metering counts
 * authenticated non-owner visitors at most once per campaign/action/day.
 * Ad impressions are requested only for sponsored cards actually rendered here.
 */
export function SponsoredMarketplaceProducts() {
  const trpc = useTRPC(), router = useRouter()
  const { data } = useQuery(trpc.marketplacePromotions.featured.queryOptions())
  const send = useMutation(trpc.marketplacePromotions.recordSponsoredEvent.mutationOptions())
  const seen = useRef(new Map<string, Promise<unknown>>())
  const trackView = (promotionId: string) => {
    const old = seen.current.get(promotionId)
    if (old)
      return old
    const task = send.mutateAsync({ promotionId, kind: "IMPRESSION" }).catch(() => { })
    seen.current.set(promotionId, task)
    return task
  }
  useEffect(() => {
    // A charged CPM impression must actually be on screen; below-the-fold cards
    // do not generate an event until at least half the placement becomes visible.
    if (!data?.length || typeof IntersectionObserver === "undefined")
      return
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.5)
          continue
        const id = (entry.target as HTMLElement).dataset.sponsoredId
        if (id) {
          void trackView(id)
          observer.unobserve(entry.target)
        }
      }
    }, { threshold: 0.5 })
    const elements = document.querySelectorAll<HTMLElement>("[data-sponsored-id]")
    elements.forEach(el => observer.observe(el))
    return () => observer.disconnect()
  }, [data])
  if (!data?.length)
    return null
  const navigate = (event: MouseEvent<HTMLAnchorElement>, promotionId: string, slug: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()
    const go = () => router.push(`/marketplace/product/${encodeURIComponent(slug)}`)
    // Never block navigation if user is logged out or the metrics endpoint is unavailable.
    const metrics = trackView(promotionId).then(() => send.mutateAsync({ promotionId, kind: "CLICK" })).catch(() => { })
    // Analytics must not hold navigation indefinitely if the server is slow.
    void Promise.race([metrics, new Promise(resolve => setTimeout(resolve, 600))]).finally(go)
  }
  return <section aria-label="Sản phẩm được tài trợ" className="space-y-3">
    <h2 className="text-lg font-semibold">Sản phẩm tài trợ</h2>
    <p className="text-xs text-muted-foreground">Quảng bá có trả phí, không phải xếp hạng uy tín. Chỉ tính lượt hợp lệ từ tài khoản đã đăng nhập; kết quả được đối soát bởi Admin.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{data.map(p => <div data-sponsored-id={p.promotionId} key={p.promotionId} className="min-w-0">
      <Link href={`/marketplace/product/${p.slug}`} onClick={e => navigate(e, p.promotionId, p.slug)} className="block h-full">
        <Card className="h-full hover:border-primary/50">
          <CardHeader>
            <div className="mb-2 w-fit rounded border bg-muted px-2 py-1 text-xs">Được tài trợ</div>
            <CardTitle className="line-clamp-2 text-sm">{p.name}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-base font-bold text-primary">{money(p.price)}</p>
            <p className="truncate text-xs text-muted-foreground">{p.store.name}</p>
          </CardContent>
        </Card>
      </Link>
    </div>)}</div>
  </section>
}

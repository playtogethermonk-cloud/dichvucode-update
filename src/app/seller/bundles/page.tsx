"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
export default function SellerBundleTools() {
  const trpc = useTRPC(), qc = useQueryClient(), [name, setName] = useState(""), [description, setDescription] = useState(""), [ids, setIds] = useState<string[]>([]), [notice, setNotice] = useState(""), [discount, setDiscount] = useState(0), [maxUses, setMaxUses] = useState(100)
  const [search, setSearch] = useState("")
  const { data: products } = useQuery(trpc.marketplaceSellerProducts.searchActiveProducts.queryOptions({ search, deliveryMode: "ALL" }))
  const { data: bundles } = useQuery(trpc.marketplaceBundles.myBundles.queryOptions())
  const { data: flags } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const refresh = () => qc.invalidateQueries({ queryKey: trpc.marketplaceBundles.myBundles.queryKey() })
  const create = useMutation(trpc.marketplaceBundles.create.mutationOptions({ onSuccess: async () => { setName(""); setDescription(""); setIds([]); setDiscount(0); setMaxUses(100); setNotice("Đã tạo combo từ các sản phẩm thật trong gian hàng."); await refresh() }, onError: e => setNotice(e.message) }))
  const toggle = useMutation(trpc.marketplaceBundles.setActive.mutationOptions({ onSuccess: async () => { setNotice("Đã cập nhật trạng thái combo."); await refresh() }, onError: e => setNotice(e.message) }))
  const eligible = (products || []).filter(p => p.status === "ACTIVE" && ["INSTANT_STOCK", "MANUAL"].includes(p.deliveryMode))
  return <div className="space-y-5">
    <MarketHeading title="Combo sản phẩm" subtitle="Gộp 2–5 mặt hàng thực tế, tùy chọn giảm tối đa 20% theo từng sản phẩm, checkout qua ví VNHost." />
    <Link href="/seller/tools" className="text-sm text-primary underline">← Công cụ gian hàng</Link>
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {flags?.sellerBundles ? <Card>
      <CardHeader>
        <CardTitle>Tạo combo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="block text-sm">Tên combo<input required minLength={5} maxLength={120} value={name} onChange={e => setName(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>
        <label className="block text-sm">Mô tả<input maxLength={600} value={description} onChange={e => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>
        <p className="text-xs text-muted-foreground">Chọn 2–5 sản phẩm đang mở bán. Có thể giảm 0–20% do Seller chịu; mức giảm được phân bổ trên từng đơn, tính lại trong checkout. Không cộng dồn voucher.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Giảm giá combo (%)<input type="number" min={0} max={20} step={1} value={discount} onChange={e => setDiscount(Number(e.target.value))} className="mt-1 w-full rounded-lg border bg-background p-2" />
          </label>
          <label className="text-sm">Số lần bán ưu đãi tối đa<input type="number" min={1} max={10000} value={maxUses} onChange={e => setMaxUses(Number(e.target.value))} className="mt-1 w-full rounded-lg border bg-background p-2" />
          </label>
        </div>
        <label className="block text-sm">Tìm sản phẩm trong gian hàng<input className="mt-1 w-full rounded-lg border bg-background p-2" value={search} onChange={e => setSearch(e.target.value)} maxLength={80} placeholder="Tìm theo tên, tối đa 60 kết quả" />
        </label>
        {ids.length > 0 && <div className="flex flex-wrap gap-2 text-xs">Đã chọn ({ids.length}): {ids.map(productId => <button className="rounded border px-2 py-1" key={productId} onClick={() => setIds(a => a.filter(x => x !== productId))} type="button">{products?.find(p => p.id === productId)?.name || productId} ×</button>)}</div>}
        <div className="max-h-72 space-y-2 overflow-y-auto">{eligible.map(p => <label key={p.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
          <input type="checkbox" checked={ids.includes(p.id)} disabled={!ids.includes(p.id) && ids.length >= 5} onChange={e => setIds(a => e.target.checked ? [...a, p.id] : a.filter(x => x !== p.id))} />{p.name}</label>)}</div>
        <Button disabled={create.isPending || name.trim().length < 5 || ids.length < 2 || ids.length > 5 || !Number.isInteger(discount) || discount < 0 || discount > 20 || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > 10000} onClick={() => create.mutate({ name, description, productIds: ids, discountPercent: discount, maxUses })}>Tạo combo</Button>
      </CardContent>
    </Card> : <p className="rounded-lg border bg-card p-3 text-sm text-muted-foreground">Admin đang tắt chức năng combo; combo cũ vẫn có thể xem nhưng không nhận đơn mới.</p>}
    <Card>
      <CardHeader>
        <CardTitle>Combo đã tạo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{!bundles?.length ? <p className="text-sm text-muted-foreground">Chưa có combo.</p> : bundles.map(b => <section key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
        <div>
          <strong className="text-sm">{b.name}</strong>
          <p className="text-xs text-muted-foreground">{b.productIds.length} sản phẩm · {b.discountPercent > 0 ? `Giảm ${b.discountPercent}% · Đã mua ${b.usedCount}/${b.maxUses}` : "Không giảm giá"} · {b.active ? "Đang mở bán" : "Đã tạm ngừng"}</p>
        </div>
        <Button variant="outline" size="sm" disabled={toggle.isPending} onClick={() => toggle.mutate({ bundleId: b.id, active: !b.active })}>{b.active ? "Tạm ngừng" : "Bật lại"}</Button>
      </section>)}</CardContent>
    </Card>
  </div>
}

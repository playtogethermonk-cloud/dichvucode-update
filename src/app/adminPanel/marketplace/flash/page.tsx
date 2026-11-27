"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function AdminOfficialFlash() {
  const trpc = useTRPC(), qc = useQueryClient(), [notice, setNotice] = useState("")
  const { data: products } = useQuery(trpc.adminMarketplaceFlash.officialProducts.queryOptions())
  const { data: campaigns } = useQuery(trpc.adminMarketplaceFlash.list.queryOptions())
  const { data: features } = useQuery(trpc.adminMarketplaceExtensions.features.queryOptions())
  const [title, setTitle] = useState(""), [productId, setProductId] = useState(""), [price, setPrice] = useState("")
  const [start, setStart] = useState(""), [end, setEnd] = useState("")
  const [limit, setLimit] = useState(10), [each, setEach] = useState(1), [budget, setBudget] = useState("")
  const refresh = () => qc.invalidateQueries({ queryKey: trpc.adminMarketplaceFlash.list.queryKey() })
  const create = useMutation(trpc.adminMarketplaceFlash.create.mutationOptions({ onSuccess: async () => { setNotice("Đã tạo chiến dịch ở trạng thái tạm dừng. Bấm kích hoạt sau khi kiểm tra."); await refresh() }, onError: e => setNotice(e.message) }))
  const toggle = useMutation(trpc.adminMarketplaceFlash.setStatus.mutationOptions({ onSuccess: async () => { setNotice("Đã cập nhật trạng thái chiến dịch."); await refresh() }, onError: e => setNotice(e.message) }))
  return <div className="mx-auto max-w-6xl space-y-5 p-3 sm:p-6">
    <div>
      <h1 className="text-2xl font-bold">Flash Sale VNHost Official</h1>
      <p className="text-sm text-muted-foreground">Đặt giá, giờ bán, giới hạn mỗi Buyer, số lượng và ngân sách giảm giá. Checkout bảo vệ hạn mức trong MongoDB transaction, không cho dùng API hàng Seller.</p>
    </div>
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
    {!features?.flashSales && <p role="alert" className="rounded-lg border p-4 text-sm text-muted-foreground">Chức năng Flash Sale đang tắt ở trang Admin Tính năng mở rộng. Cần bật để tạo và nhận đơn chiến dịch.</p>}
    <Card>
      <CardHeader>
        <CardTitle>Tạo chiến dịch mới</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Tiêu đề<input className="mt-1 w-full rounded-lg border bg-background p-2" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} />
        </label>
        <label className="text-sm">Sản phẩm Official (không dùng Supplier API)<select value={productId} onChange={e => setProductId(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2">
          <option value="">Chọn sản phẩm</option>{products?.map(p => <option key={p.id} value={p.id}>{p.name} · {money(p.price)}</option>)}</select>
        </label>
        <label className="text-sm">Giá trong chiến dịch (VNĐ)<input type="number" min={1000} className="mt-1 w-full rounded-lg border bg-background p-2" value={price} onChange={e => setPrice(e.target.value)} />
        </label>
        <label className="text-sm">Tổng số tài nguyên tối đa<input type="number" min={1} max={100000} className="mt-1 w-full rounded-lg border bg-background p-2" value={limit} onChange={e => setLimit(Number(e.target.value))} />
        </label>
        <label className="text-sm">Bắt đầu (theo giờ máy Admin)<input type="datetime-local" className="mt-1 w-full rounded-lg border bg-background p-2" value={start} onChange={e => setStart(e.target.value)} />
        </label>
        <label className="text-sm">Kết thúc (tối đa 30 ngày)<input type="datetime-local" className="mt-1 w-full rounded-lg border bg-background p-2" value={end} onChange={e => setEnd(e.target.value)} />
        </label>
        <label className="text-sm">Giới hạn tài nguyên mỗi Buyer<input type="number" min={1} max={10} className="mt-1 w-full rounded-lg border bg-background p-2" value={each} onChange={e => setEach(Number(e.target.value))} />
        </label>
        <label className="text-sm">Ngân sách giảm giá tối đa (VNĐ)<input type="number" min={1000} max={1000000000} className="mt-1 w-full rounded-lg border bg-background p-2" value={budget} onChange={e => setBudget(e.target.value)} />
        </label>
        <div className="sm:col-span-2">
          <Button disabled={!features?.flashSales || create.isPending || title.trim().length < 5 || !productId || Number(price) < 1000 || !start || !end || Number(budget) < 1000} onClick={() => create.mutate({ productId, title, price: Number(price), startsAt: new Date(start), endsAt: new Date(end), limitUnits: limit, perBuyerLimit: each, maxBudget: Number(budget) })}>Tạo chiến dịch (chưa kích hoạt)</Button>
        </div>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Chiến dịch hiện có</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">{!campaigns?.length ? <p className="text-sm text-muted-foreground">Chưa có chiến dịch Official.</p> : campaigns.map(c => <section key={c.id} className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{c.title}</strong>
          <span className="rounded-md border px-2 py-1 text-xs">{c.status}</span>
        </div>
        <p>Giá {money(c.price)} · Đã bán {c.usedUnits}/{c.limitUnits} tài nguyên · Đã dùng ngân sách {money(c.usedBudget)}/{money(c.maxBudget)}</p>
        <p className="text-xs text-muted-foreground">{new Date(c.startsAt).toLocaleString("vi-VN")} – {new Date(c.endsAt).toLocaleString("vi-VN")} · Mỗi Buyer tối đa {c.perBuyerLimit}</p>
        <div>
          <Button size="sm" variant={c.status === "ACTIVE" ? "outline" : "default"} disabled={toggle.isPending || !features?.flashSales} onClick={() => {
            if (window.confirm(c.status === "ACTIVE" ? "Tạm dừng bán Flash Sale?" : "Kích hoạt chiến dịch giá giảm bằng tiền thật?"))
              toggle.mutate({ campaignId: c.id, status: c.status === "ACTIVE" ? "PAUSED" : "ACTIVE" })
          }}>{c.status === "ACTIVE" ? "Tạm dừng" : "Kích hoạt"}</Button>
        </div>
      </section>)}</CardContent>
    </Card>
  </div>
}

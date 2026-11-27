"use client"
import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
const money = (v: number) => new Intl.NumberFormat("vi-VN").format(v) + "đ"
type Tab = "wholesale" | "negotiation" | "batches" | "milestone" | "automation" | "finance"
export default function SellerAdvancedMarketplace() {
  const trpc = useTRPC(), qc = useQueryClient()
  const [tab, setTab] = useState<Tab>("wholesale"), [notice, setNotice] = useState("")
  const [productId, setProductId] = useState(""), [productSearch, setProductSearch] = useState(""), [tiers, setTiers] = useState("")
  const [batchLabel, setBatchLabel] = useState(""), [batchLines, setBatchLines] = useState("")
  const [buyerId, setBuyerId] = useState(""), [contractTitle, setContractTitle] = useState(""), [milestoneLines, setMilestoneLines] = useState("")
  const [ruleMin, setRuleMin] = useState("1000"), [ruleMax, setRuleMax] = useState("100000"), [ruleTarget, setRuleTarget] = useState("10000"), [ruleLow, setRuleLow] = useState("10"), [ruleMode, setRuleMode] = useState<"SUGGEST" | "AUTO">("SUGGEST"), [unitCost, setUnitCost] = useState("0")
  const [counter, setCounter] = useState<Record<string, string>>({}), [traceId, setTraceId] = useState("")
  const { data: features } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: products } = useQuery(trpc.marketplaceSellerProducts.searchActiveProducts.queryOptions({ search: productSearch, deliveryMode: "ALL" }))
  const { data: wholesale } = useQuery(trpc.marketplaceV4.sellerWholesale.queryOptions())
  const { data: negotiations } = useQuery(trpc.marketplaceV4.sellerNegotiations.queryOptions())
  const { data: trace } = useQuery({ ...trpc.marketplaceV4.batchTrace.queryOptions({ id: traceId || "000000000000000000000000" }), enabled: !!traceId })
  const { data: batches } = useQuery(trpc.marketplaceV4.sellerBatches.queryOptions())
  const { data: milestones } = useQuery(trpc.marketplaceV4.sellerMilestones.queryOptions())
  const { data: rules } = useQuery(trpc.marketplaceV4.sellerRules.queryOptions())
  const { data: costs } = useQuery(trpc.marketplaceV4.myCosts.queryOptions())
  const { data: profit } = useQuery(trpc.marketplaceV4.sellerProfit.queryOptions({ days: 30 }))
  const { data: audit } = useQuery(trpc.marketplaceV4.sellerAudit.queryOptions())
  const onSuccess = (message: string) => async () => {
    setNotice(message)
    await Promise.all([
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.sellerWholesale.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.sellerNegotiations.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.sellerBatches.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.sellerMilestones.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.sellerRules.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.myCosts.queryKey() }),
    ])
  }
  const onError = (e: { message: string }) => setNotice(e.message)
  const saveWholesale = useMutation(trpc.marketplaceV4.setWholesale.mutationOptions({ onSuccess: onSuccess("Đã lưu giá sỉ."), onError }))
  const reply = useMutation(trpc.marketplaceV4.sellerRespond.mutationOptions({ onSuccess: onSuccess("Đã phản hồi đề xuất giá."), onError }))
  const importBatch = useMutation(trpc.marketplaceV4.importBatch.mutationOptions({ onSuccess: onSuccess("Đã xử lý lô nhập kho."), onError }))
  const quarantine = useMutation(trpc.marketplaceV4.quarantineBatch.mutationOptions({ onSuccess: onSuccess("Đã cập nhật trạng thái lô."), onError }))
  const createMilestones = useMutation(trpc.marketplaceV4.createMilestones.mutationOptions({ onSuccess: onSuccess("Đã gửi đề xuất hợp đồng cho Buyer."), onError }))
  const setRule = useMutation(trpc.marketplaceV4.setPricingRule.mutationOptions({ onSuccess: onSuccess("Đã lưu quy tắc giá."), onError }))
  const setCost = useMutation(trpc.marketplaceV4.setProductCost.mutationOptions({ onSuccess: onSuccess("Đã lưu giá vốn. Chỉ đơn mới được lưu giá vốn tại checkout."), onError }))
  const tabs: {
    id: Tab
    label: string
  }[] = [{ id: "wholesale", label: "Giá sỉ" }, { id: "negotiation", label: "Thương lượng" }, { id: "batches", label: "Lô hàng" }, { id: "milestone", label: "Theo mốc" }, { id: "automation", label: "Quy tắc giá" }, { id: "finance", label: "Lợi nhuận & nhật ký" }]
  const field = "mt-1 w-full min-w-0 rounded-lg border border-border bg-background p-2 text-sm"
  return <div className="mx-auto max-w-6xl space-y-5">
    <MarketHeading title="Công cụ Seller nâng cao" subtitle="Tích hợp với Dashboard VNHost. Chỉ quản lý sản phẩm Seller, không kết nối API nhà cung cấp." />
    <Link className="text-sm text-primary underline" href="/seller/dashboard">← Trung tâm gian hàng</Link>
    <div className="flex flex-wrap gap-2" role="tablist">{tabs.map(x => <Button key={x.id} type="button" role="tab" aria-selected={tab === x.id} size="sm" variant={tab === x.id ? "default" : "outline"} onClick={() => setTab(x.id)}>{x.label}</Button>)}</div>
    {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
    {tab !== "negotiation" && tab !== "finance" && <label className="block max-w-xl text-sm">Chọn sản phẩm Seller
      <input className={field} value={productSearch} onChange={e => setProductSearch(e.target.value)} maxLength={80} placeholder="Tìm sản phẩm thật trong gian hàng" />
      <select className={field} value={productId} onChange={e => setProductId(e.target.value)}>
        <option value="">Chọn sản phẩm</option>{products?.filter(x => x.deliveryMode !== "SUPPLIER_API").map(p => <option value={p.id} key={p.id}>{p.name} · {money(p.price)}</option>)}</select>
    </label>}
    {tab === "wholesale" && <Card>
      <CardHeader>
        <CardTitle>Bậc giá sỉ theo số lượng</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">Mỗi dòng ghi số lượng tối thiểu:đơn giá. Số lượng tăng và đơn giá giảm dần; giá cuối cùng do backend tính. Chỉ bật sau khi Admin mở tính năng.</p>
        <textarea className={field} rows={5} value={tiers} onChange={e => setTiers(e.target.value)} placeholder="10:9500" />
        <Button disabled={!productId || !features?.wholesale || saveWholesale.isPending} onClick={() => { const parsed = tiers.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(x => { const [q, p] = x.split(":"); return { minQuantity: Number(q), unitPrice: Number(p) } }); saveWholesale.mutate({ productId, tiers: parsed, active: true }) }}>Lưu bậc giá</Button>
        {!features?.wholesale && <p className="text-sm text-muted-foreground">Admin chưa bật tính năng giá sỉ.</p>}
        {wholesale?.map(r => <div key={r.id} className="rounded-lg border p-3 text-sm">Sản phẩm {r.productId} · {r.active ? "Đang áp dụng" : "Tắt"}<p className="mt-1 text-muted-foreground">{r.tiers.map(t => `Từ ${t.minQuantity}: ${money(t.unitPrice)}`).join(" · ") || "Chưa có bậc giá"}</p>
        </div>)}
      </CardContent>
    </Card>}
    {tab === "negotiation" && <Card>
      <CardHeader>
        <CardTitle>Đề xuất giá từ Buyer</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">{!negotiations?.length ? <p className="text-sm text-muted-foreground">Chưa có yêu cầu thương lượng.</p> : negotiations.map(n => <div key={n.id} className="rounded-lg border p-3 text-sm">
        <p className="font-medium">{n.quantity} đơn vị · {money(n.unitPrice)}/đơn vị · {n.status}</p>
        <p className="break-all text-xs text-muted-foreground">Buyer: {n.buyerId} · Sản phẩm: {n.productId}</p>
        <p className="my-2 whitespace-pre-wrap">{n.message}</p>{n.status === "PENDING" && features?.negotiations && <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={reply.isPending} onClick={() => reply.mutate({ id: n.id, action: "ACCEPT" })}>Chấp nhận</Button>
          <Button size="sm" variant="outline" disabled={reply.isPending} onClick={() => reply.mutate({ id: n.id, action: "DECLINE" })}>Từ chối</Button>
          <input className="w-36 rounded-lg border bg-background p-2 text-sm" type="number" min={1000} placeholder="Đơn giá trả lại" value={counter[n.id] || ""} onChange={e => setCounter(v => ({ ...v, [n.id]: e.target.value }))} />
          <Button size="sm" variant="outline" disabled={reply.isPending || !(Number(counter[n.id]) >= 1000)} onClick={() => reply.mutate({ id: n.id, action: "COUNTER", unitPrice: Number(counter[n.id]) })}>Trả giá ngược</Button>
        </div>}</div>)}</CardContent>
    </Card>}
    {tab === "batches" && <Card>
      <CardHeader>
        <CardTitle>Nhập kho theo lô và truy vết</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">Chỉ nhập kho giao ngay. Mỗi dòng là một tài nguyên; dữ liệu được mã hóa. Hàng trùng hash không nhập lại.</p>
        <input className={field} placeholder="Tên hoặc mã lô" value={batchLabel} onChange={e => setBatchLabel(e.target.value)} />
        <textarea className={field} rows={5} placeholder="Mỗi dòng một tài nguyên" value={batchLines} onChange={e => setBatchLines(e.target.value)} />
        <Button disabled={!productId || batchLabel.trim().length < 3 || !batchLines.trim() || !features?.stockBatches || importBatch.isPending} onClick={() => importBatch.mutate({ productId, label: batchLabel, lines: batchLines.split(/\r?\n/).map(x => x.trim()).filter(Boolean) })}>Nhập lô</Button>
        {batches?.map(b => <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <span>{b.label} · {b.status} · Đã thêm {b.added}, trùng {b.duplicates}</span>
          <Button size="sm" variant="outline" disabled={quarantine.isPending} onClick={() => {
            if (window.confirm(b.status === "ACTIVE" ? "Cách ly hàng chưa giao thuộc lô này?" : "Mở bán lại tài nguyên chưa giao của lô này?"))
              quarantine.mutate({ id: b.id, quarantine: b.status === "ACTIVE" })
          }}>{b.status === "ACTIVE" ? "Cách ly lô" : "Khôi phục lô"}</Button>
          <Button size="sm" variant="outline" onClick={() => setTraceId(b.id)}>Truy vết đơn</Button>
        </div>)}
        {traceId && <section className="rounded-lg border p-3">
          <h3 className="font-medium">Tài nguyên thuộc lô {traceId}</h3>{trace?.truncated && <p className="text-xs text-muted-foreground">Danh sách đang giới hạn 200 dòng.</p>}{trace?.stocks.map(item => <p key={item.id} className="break-all border-b py-1 text-xs">{item.status} · {item.id} {item.orderId ? `· Đơn ${item.orderId}` : ""}</p>)}</section>}</CardContent>
    </Card>}
    {tab === "milestone" && <Card>
      <CardHeader>
        <CardTitle>Đề xuất hợp đồng giao theo mốc</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">Dành cho sản phẩm giao thủ công. Mỗi mốc có số tiền riêng; Buyer thanh toán chủ động cho từng mốc qua ví VNHost.</p>
        <input className={field} placeholder="ObjectId Buyer" value={buyerId} onChange={e => setBuyerId(e.target.value)} />
        <input className={field} placeholder="Tên hợp đồng" value={contractTitle} onChange={e => setContractTitle(e.target.value)} />
        <textarea className={field} rows={4} value={milestoneLines} onChange={e => setMilestoneLines(e.target.value)} placeholder="Tên mốc|số tiền" />
        <Button disabled={!features?.milestoneContracts || !productId || !/^[0-9a-f]{24}$/i.test(buyerId) || contractTitle.trim().length < 5 || createMilestones.isPending} onClick={() => createMilestones.mutate({ buyerId, productId, title: contractTitle, milestones: milestoneLines.split(/\r?\n/).filter(Boolean).map(line => { const [title, amount] = line.split("|"); return { title: title?.trim() || "", amount: Number(amount) } }) })}>Gửi hợp đồng</Button>
        {milestones?.map(c => <div key={c.id} className="rounded-lg border p-3 text-sm">
          <strong>{c.title}</strong> · {c.status}<p className="text-xs text-muted-foreground">Buyer: {c.buyerId}</p>{c.milestones.map(m => <p key={m.id} className="mt-2">{m.title} · {money(m.amount)} · {m.orderId ? <Link className="text-primary underline" href={`/seller/orders`}>Đã có đơn {m.orderId}</Link> : "Chưa thanh toán"}</p>)}</div>)}</CardContent>
    </Card>}
    {tab === "automation" && <Card>
      <CardHeader>
        <CardTitle>Quy tắc giá tồn kho thấp</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">Chọn gợi ý giá hoặc Seller chủ động cho phép tự cập nhật. Tối đa một lần kiểm tra mỗi 12 giờ, có nhật ký giá trước/sau.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label>Giá tối thiểu<input className={field} type="number" value={ruleMin} onChange={e => setRuleMin(e.target.value)} />
          </label>
          <label>Giá tối đa<input className={field} type="number" value={ruleMax} onChange={e => setRuleMax(e.target.value)} />
          </label>
          <label>Giá mục tiêu<input className={field} type="number" value={ruleTarget} onChange={e => setRuleTarget(e.target.value)} />
          </label>
          <label>Kho ít hơn<input className={field} type="number" value={ruleLow} onChange={e => setRuleLow(e.target.value)} />
          </label>
        </div>
        <select className={field} value={ruleMode} onChange={e => setRuleMode(e.target.value as typeof ruleMode)}>
          <option value="SUGGEST">Chỉ gợi ý, Seller quyết định</option>
          <option value="AUTO">Tự cập nhật trong giới hạn đã thiết lập</option>
        </select>
        <Button disabled={!productId || !features?.sellerAutomation || setRule.isPending} onClick={() => setRule.mutate({ productId, minPrice: Number(ruleMin), maxPrice: Number(ruleMax), targetPrice: Number(ruleTarget), stockBelow: Number(ruleLow), mode: ruleMode, active: true })}>Lưu quy tắc</Button>
        {rules?.rules.map(r => <p key={r.id} className="rounded-lg border p-3 text-sm">Sản phẩm {r.productId} · {r.mode} · Khi kho dưới {r.stockBelow} → {money(r.targetPrice)}</p>)}
        {rules?.notices.map(r => <p key={r.id} className="rounded-lg border bg-muted p-3 text-sm">{r.message}</p>)}
      </CardContent>
    </Card>}
    {tab === "finance" && <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Ước tính lợi nhuận đã quyết toán — 30 ngày</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">{profit ? <>
          <p>Đơn đã quyết toán: {profit.orders}</p>
          <p>Doanh thu: {money(profit.gross)}</p>
          <p>Phí sàn: {money(profit.fees)}</p>
          <p>Seller thực nhận trước giá vốn: {money(profit.net)}</p>
          <p>Giá vốn theo snapshot: {profit.costTotal === null ? "Chưa đủ dữ liệu" : money(profit.costTotal)}</p>
          <p className="font-medium">Lợi nhuận ước tính: {profit.estimatedProfit === null ? "Chưa đủ dữ liệu" : money(profit.estimatedProfit)}</p>
          <p className="text-muted-foreground">{profit.note}</p></> : "Đang đọc dữ liệu quyết toán..."}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Khai báo giá vốn cho đơn mới</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <input className={field} value={productSearch} onChange={e => setProductSearch(e.target.value)} maxLength={80} placeholder="Tìm sản phẩm" />
          <select className={field} value={productId} onChange={e => setProductId(e.target.value)}>
            <option value="">Chọn sản phẩm</option>{products?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <input type="number" min={0} className={field} value={unitCost} onChange={e => setUnitCost(e.target.value)} />
          <Button disabled={!productId || setCost.isPending} onClick={() => setCost.mutate({ productId, unitCost: Number(unitCost) })}>Lưu giá vốn</Button>{costs?.map(c => <p className="break-all text-xs text-muted-foreground" key={c.productId}>{c.productId}: {money(c.unitCost)}</p>)}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Nhật ký nhân viên và tự động hóa</CardTitle>
        </CardHeader>
        <CardContent>{!audit?.length ? <p className="text-sm text-muted-foreground">Chưa có thao tác được ghi nhận.</p> : audit.map(a => <p key={a.id} className="border-b py-2 text-xs">{new Date(a.createdAt).toLocaleString("vi-VN")} · {a.action} · {a.entityType} · Tài khoản {a.actorId}</p>)}</CardContent>
      </Card>
    </div>}
  </div>
}

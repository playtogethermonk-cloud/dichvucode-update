"use client"
import { useClockNow } from "@/hooks/use-clock-now"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { RefreshCw, Save, Loader2, Package, Receipt, AlertTriangle, Clock3 } from "lucide-react"
type ProxyProduct = {
  id: string
  code: string
  name: string
  category: string
  dedicated: boolean
  minDays: number
  maxDays: number
  maxQuantity: number
  typeChangeFeeVnd: number
  typeChangeSellFeeVnd: number
  effectiveTypeChangeSellFeeVnd: number
  markupPercent: number
  markupFixedPerDayVnd: number
  visible: boolean
  providerEnabled: boolean
  tiers: {
    minDays: number
    maxDays: number
    sourcePricePerDayVnd: number
    pricePerDayVnd: number
  }[]
}
const fmt = (n: number) => `${Number(n || 0).toLocaleString("vi-VN")}đ`
export type AdminProxySection = "catalog" | "orders" | "operations"
export function AdminProxyClient({ section = "catalog" }: {
  section?: AdminProxySection
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const [drafts, setDrafts] = useState<Record<string, {
    markupPercent: string
    markupFixedPerDayVnd: string
    typeChangeSellFeeVnd: string
    visible: boolean
  }>>({})
  const now = useClockNow()
  const [orderStatus, setOrderStatus] = useState("")
  const products = useQuery({ ...trpc.adminProxy.products.queryOptions(), enabled: section === "catalog" })
  const orders = useQuery({ ...trpc.adminProxy.orders.queryOptions({ page: 1, limit: 30, status: orderStatus ? orderStatus as "processing" | "pending" | "reconciliation_required" | "delivered" | "partial" | "failed" : undefined }), enabled: section === "orders" || section === "catalog" })
  const operations = useQuery({ ...trpc.adminProxy.operations.queryOptions({ page: 1, limit: 50 }), enabled: section === "operations" })
  const orderItems = Array.isArray(orders.data?.items) ? orders.data.items : []
  const operationItems = Array.isArray(operations.data?.items) ? operations.data.items : []
  const sync = useMutation(trpc.adminProxy.syncCatalog.mutationOptions({
    onSuccess: async (result) => {
      toast.success(result.message)
      await queryClient.invalidateQueries({ queryKey: trpc.adminProxy.products.queryKey() })
    },
    onError: (error) => toast.error(error.message),
  }))
  const save = useMutation(trpc.adminProxy.updateProduct.mutationOptions({
    onSuccess: async (result) => {
      toast.success(`Đã cập nhật giá ${result.name}`)
      await queryClient.invalidateQueries({ queryKey: trpc.adminProxy.products.queryKey() })
      await queryClient.invalidateQueries({ queryKey: trpc.proxy.products.queryKey() })
      setDrafts((old) => { const next = { ...old }; delete next[result.id]; return next })
    },
    onError: (error) => toast.error(error.message),
  }))
  const reconcile = useMutation(trpc.adminProxy.reconcileFailed.mutationOptions({
    onSuccess: async () => {
      toast.success("Đã xác nhận thất bại và giải phóng khoản giữ ví")
      await queryClient.invalidateQueries({ queryKey: trpc.adminProxy.orders.queryKey() })
    },
    onError: (error) => toast.error(error.message),
  }))
  const confirmFailure = (orderId: string) => {
    const evidence = window.prompt("Nhập bằng chứng CloudNest xác nhận đơn thất bại/đã hoàn tiền (mã ticket hoặc nội dung đối soát):")
    if (!evidence?.trim())
      return
    reconcile.mutate({ orderId, evidence: evidence.trim() })
  }
  const refreshOperation = useMutation(trpc.adminProxy.refreshOperation.mutationOptions({
    onSuccess: async (result) => {
      toast.success(result.message || "Đã đồng bộ thao tác từ CloudNest")
      await queryClient.invalidateQueries({ queryKey: trpc.adminProxy.operations.queryKey() })
    },
    onError: (error) => toast.error(error.message),
  }))
  const reconcileOperation = useMutation(trpc.adminProxy.reconcileOperationFailed.mutationOptions({
    onSuccess: async () => {
      toast.success("Đã giải phóng khoản giữ ví của thao tác thất bại")
      await queryClient.invalidateQueries({ queryKey: trpc.adminProxy.operations.queryKey() })
    },
    onError: (error) => toast.error(error.message),
  }))
  const confirmOperationFailure = (operationId: string) => {
    const evidence = window.prompt("Chỉ xác nhận khi CloudNest đã xác nhận thao tác không thực hiện/không trừ tiền. Nhập mã ticket hoặc bằng chứng đối soát:")
    if (!evidence?.trim())
      return
    reconcileOperation.mutate({ operationId, evidence: evidence.trim() })
  }
  const reconcileOperationCompleted = useMutation(trpc.adminProxy.reconcileOperationCompleted.mutationOptions({
    onSuccess: async () => {
      toast.success("Đã chốt thao tác và đối soát khoản thu khách hàng")
      await queryClient.invalidateQueries({ queryKey: trpc.adminProxy.operations.queryKey() })
    },
    onError: (error) => toast.error(error.message),
  }))
  const confirmOperationCompleted = (operationId: string) => {
    const evidence = window.prompt("Chỉ xác nhận khi đã xác minh CloudNest thực hiện thao tác. Nhập mã ticket hoặc bằng chứng đối soát:")
    if (!evidence?.trim())
      return
    reconcileOperationCompleted.mutate({ operationId, evidence: evidence.trim() })
  }
  const draftFor = (item: ProxyProduct) => drafts[item.id] || {
    markupPercent: String(item.markupPercent),
    markupFixedPerDayVnd: String(item.markupFixedPerDayVnd),
    // Existing products with no separate retail value start at provider cost.
    typeChangeSellFeeVnd: String(Math.max(item.typeChangeSellFeeVnd || 0, item.typeChangeFeeVnd || 0)),
    visible: item.visible,
  }
  const updateDraft = (item: ProxyProduct, patch: Partial<{
    markupPercent: string
    markupFixedPerDayVnd: string
    typeChangeSellFeeVnd: string
    visible: boolean
  }>) => {
    setDrafts((old) => ({ ...old, [item.id]: { ...draftFor(item), ...patch } }))
  }
  const saveProduct = (item: ProxyProduct) => {
    const draft = draftFor(item)
    const markupPercent = Number(draft.markupPercent)
    const markupFixedPerDayVnd = Number(draft.markupFixedPerDayVnd)
    const typeChangeSellFeeVnd = Number(draft.typeChangeSellFeeVnd)
    if (!Number.isFinite(markupPercent) || markupPercent < 0 || markupPercent > 500 || !Number.isSafeInteger(markupFixedPerDayVnd) || markupFixedPerDayVnd < 0) {
      toast.error("Markup giá thuê Proxy không hợp lệ")
      return
    }
    if (!Number.isSafeInteger(typeChangeSellFeeVnd) || typeChangeSellFeeVnd < item.typeChangeFeeVnd || typeChangeSellFeeVnd > 100000000) {
      toast.error(`Giá bán đổi giao thức phải lớn hơn hoặc bằng giá vốn CloudNest (${fmt(item.typeChangeFeeVnd)})`)
      return
    }
    save.mutate({ id: item.id, markupPercent, markupFixedPerDayVnd, typeChangeSellFeeVnd, visible: draft.visible })
  }
  return (<div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">DỊCH VỤ / PROXY</p>
          <h1 className="mt-1 text-2xl font-bold">{section === "catalog" ? "Catalog & giá bán Proxy" : section === "orders" ? "Đơn hàng Proxy" : "Đối soát thao tác Proxy"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{section === "catalog" ? "Đồng bộ sản phẩm từ CloudNest và cấu hình giá bán VNHOST." : section === "orders" ? "Theo dõi đơn mua, số tiền thu, giá vốn và xử lý đơn cần đối soát." : "Theo dõi gia hạn, đổi giao thức và thay đổi thông tin đăng nhập đang chờ xác minh."}</p>
        </div>
        {section === "catalog" ? <Button onClick={() => sync.mutate()} disabled={sync.isPending}>
          <RefreshCw className={`mr-2 h-4 w-4 ${sync.isPending ? "animate-spin" : ""}`} />{sync.isPending ? "Đang đồng bộ..." : "Đồng bộ catalog CloudNest"}</Button> : null}
      </div>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Điều hướng quản trị Proxy">
        <Link href="/adminPanel/proxy" className={`rounded-md border px-3 py-2 transition-colors ${section === "catalog" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>Catalog & giá bán</Link>
        <Link href="/adminPanel/proxy/orders" className={`rounded-md border px-3 py-2 transition-colors ${section === "orders" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>Đơn hàng</Link>
        <Link href="/adminPanel/proxy/operations" className={`rounded-md border px-3 py-2 transition-colors ${section === "operations" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>Đối soát thao tác</Link>
        <Link href="/adminPanel/proxy/config" className="rounded-md border px-3 py-2 transition-colors hover:bg-muted">Cấu hình API</Link>
      </nav>
    </div>

    {section === "catalog" ? (<div className="grid gap-4 md:grid-cols-3">
      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <Package className="h-8 w-8 text-primary" />
          <div>
            <p className="text-2xl font-bold">{products.data?.length ?? "—"}</p>
            <p className="text-xs text-muted-foreground">Sản phẩm đã đồng bộ</p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <Receipt className="h-8 w-8 text-primary" />
          <div>
            <p className="text-2xl font-bold">{orders.data?.total ?? "—"}</p>
            <p className="text-xs text-muted-foreground">Đơn Proxy</p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <AlertTriangle className="h-8 w-8 text-amber-500" />
          <div>
            <p className="text-2xl font-bold">{orders.data ? orderItems.filter((item) => ["pending", "reconciliation_required"].includes(item.status)).length : "—"}</p>
            <p className="text-xs text-muted-foreground">Đơn cần đối soát (30 gần nhất)</p>
          </div>
        </CardContent>
      </Card>
    </div>) : null}

    {section === "catalog" ? (<Card>
      <CardHeader>
        <CardTitle>Catalog và giá bán</CardTitle>
        <CardDescription>Giá thuê Proxy dùng markup riêng theo ngày. Giá bán đổi HTTP/SOCKS5 được cấu hình riêng theo từng sản phẩm và luôn có mức sàn bằng phí CloudNest hiện tại.</CardDescription>
      </CardHeader>
      <CardContent>
        {products.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Đang tải catalog...</p> : products.isError ? <p className="py-8 text-center text-sm text-destructive">{products.error.message}</p> : products.data?.length ? <div className="space-y-4">
          {(products.data as ProxyProduct[]).map((item) => {
            const draft = draftFor(item)
            const firstTier = item.tiers[0]
            const sourcePrice = firstTier?.sourcePricePerDayVnd || 0
            const sellPrice = Math.ceil(sourcePrice * (1 + Number(draft.markupPercent || 0) / 100) + Number(draft.markupFixedPerDayVnd || 0))
            const configuredTypeChangeSellFee = Number(draft.typeChangeSellFeeVnd || 0)
            const effectiveTypeChangeSellFee = Math.max(item.typeChangeFeeVnd, configuredTypeChangeSellFee)
            return <div key={item.id} className="rounded-xl border p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{item.name}</h3>
                    <Badge variant={item.providerEnabled ? "default" : "destructive"}>{item.providerEnabled ? "Provider đang bán" : "Provider tạm ngừng"}</Badge>
                    <Badge variant="outline">{item.dedicated ? "Dedicated" : "Shared"}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{item.code} · {item.category} · {item.minDays}–{item.maxDays} ngày · tối đa {item.maxQuantity} IP</p>
                  <p className="mt-2 text-sm">Giá nhập: <strong>{fmt(sourcePrice)}/ngày</strong> · Giá bán xem trước: <strong className="text-primary">{fmt(sellPrice)}/ngày</strong>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">{item.tiers.map((tier) => <span key={`${tier.minDays}-${tier.maxDays}`} className="rounded-md bg-muted px-2 py-1 text-xs">{tier.minDays}–{tier.maxDays} ngày: nhập {fmt(tier.sourcePricePerDayVnd)} / bán {fmt(tier.pricePerDayVnd)}</span>)}</div>
                </div>
                <div className="grid w-full gap-2 sm:grid-cols-2 lg:max-w-2xl">
                  <label className="space-y-1 text-xs text-muted-foreground">Markup giá thuê (%)<Input type="number" min="0" max="500" step="0.1" value={draft.markupPercent} onChange={(event) => updateDraft(item, { markupPercent: event.target.value })} />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">Cộng thêm giá thuê/ngày (đ)<Input type="number" min="0" step="1" value={draft.markupFixedPerDayVnd} onChange={(event) => updateDraft(item, { markupFixedPerDayVnd: event.target.value })} />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">Giá bán đổi HTTP/SOCKS5 (đ/lần)<Input type="number" min={item.typeChangeFeeVnd} max="100000000" step="1" value={draft.typeChangeSellFeeVnd} onChange={(event) => updateDraft(item, { typeChangeSellFeeVnd: event.target.value })} />
                    <span className="block text-[11px]">Giá vốn CloudNest: <strong>{fmt(item.typeChangeFeeVnd)}</strong> · Giá bán áp dụng: <strong className="text-primary">{fmt(effectiveTypeChangeSellFee)}</strong> · Lợi nhuận: <strong className={effectiveTypeChangeSellFee > item.typeChangeFeeVnd ? "text-emerald-600" : "text-muted-foreground"}>{fmt(effectiveTypeChangeSellFee - item.typeChangeFeeVnd)}</strong>
                    </span>{configuredTypeChangeSellFee < item.typeChangeFeeVnd ? <span className="block text-[11px] text-amber-600">Giá cấu hình thấp hơn giá vốn; hệ thống tự nâng giá thu khách lên bằng giá vốn để không lỗ.</span> : null}</label>
                  <div className="flex flex-wrap items-end justify-between gap-2 sm:col-span-2">
                    <label className="flex h-10 items-center gap-2 text-sm">
                      <input type="checkbox" checked={draft.visible} onChange={(event) => updateDraft(item, { visible: event.target.checked })} /> Hiển thị bán</label>
                    <Button size="sm" onClick={() => saveProduct(item)} disabled={save.isPending}>
                      <Save className="mr-2 h-3.5 w-3.5" />Lưu cấu hình</Button>
                  </div>
                </div>
              </div>
            </div>
          })}
        </div> : <div className="py-10 text-center">
          <Package className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="font-medium">Chưa có catalog Proxy</p>
          <p className="mt-1 text-sm text-muted-foreground">Nhấn “Đồng bộ catalog CloudNest” để lấy sản phẩm.</p>
        </div>}
      </CardContent>
    </Card>) : null}

    {section === "orders" ? (<Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Đơn hàng Proxy</CardTitle>
          <CardDescription>Theo dõi giá bán, chi phí và trạng thái giao Proxy.</CardDescription>
        </div>
        <select className="h-9 rounded-md border bg-background px-3 text-sm" value={orderStatus} onChange={(event) => setOrderStatus(event.target.value)}>
          <option value="">Tất cả trạng thái</option>
          <option value="pending">Pending</option>
          <option value="reconciliation_required">Cần đối soát</option>
          <option value="delivered">Đã giao</option>
          <option value="partial">Giao thiếu</option>
          <option value="failed">Thất bại</option>
        </select>
      </CardHeader>
      <CardContent>
        {orders.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Đang tải đơn hàng...</p> : orders.isError ? <p className="py-8 text-center text-sm text-destructive">{orders.error.message}</p> : orderItems.length ? <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="p-2">Đơn / User</th>
                <th className="p-2">Sản phẩm</th>
                <th className="p-2">Số lượng</th>
                <th className="p-2">Giá bán thu</th>
                <th className="p-2">Giá vốn</th>
                <th className="p-2">Trạng thái</th>
                <th className="p-2">Thông tin</th>
              </tr>
            </thead>
            <tbody>{orderItems.map((item) => <tr key={item.id} className="border-b last:border-0">
              <td className="p-2">
                <p className="font-medium">{item.orderNo || item.id.slice(-8)}</p>
                <p className="text-xs text-muted-foreground">{item.user?.username || item.user?.email || item.user?.id || "—"}</p>
              </td>
              <td className="p-2">{item.productName}<p className="text-xs text-muted-foreground">{item.days} ngày</p>
              </td>
              <td className="p-2">{item.fulfilled}/{item.quantity}</td>
              <td className="p-2 font-medium">{fmt(item.chargedAmount)}</td>
              <td className="p-2">{fmt(item.providerChargedVnd ?? item.totalCost)}</td>
              <td className="p-2">
                <Badge variant={item.status === "delivered" || item.status === "partial" ? "default" : item.status === "failed" ? "destructive" : "secondary"}>{item.status}</Badge>
              </td>
              <td className="max-w-[260px] p-2 text-xs text-muted-foreground">
                <p className="truncate" title={item.providerMessage || ""}>{item.providerMessage || "—"}</p>{["pending", "reconciliation_required"].includes(item.status) ? <Button className="mt-2" size="sm" variant="outline" disabled={reconcile.isPending} onClick={() => confirmFailure(item.id)}>Xác nhận lỗi/đã hoàn</Button> : null}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="py-8 text-center text-sm text-muted-foreground">Chưa có đơn hàng Proxy.</p>}
      </CardContent>
    </Card>) : null}

    {section === "operations" ? (<Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock3 className="h-5 w-5" />Thao tác Proxy cần đối soát</CardTitle>
        <CardDescription>Gia hạn, đổi giao thức và đổi thông tin đăng nhập. Thao tác processing chỉ cho phép đối soát sau 10 phút; việc xác nhận hoàn tất luôn kiểm tra lại trạng thái CloudNest.</CardDescription>
      </CardHeader>
      <CardContent>
        {operations.isLoading ? <p className="py-6 text-center text-sm text-muted-foreground">Đang tải thao tác...</p> : operations.isError ? <p className="py-6 text-center text-sm text-destructive">{operations.error.message}</p> : operationItems.length ? <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="p-2">Khách hàng</th>
                <th className="p-2">Proxy</th>
                <th className="p-2">Thao tác</th>
                <th className="p-2">Tài chính</th>
                <th className="p-2">Trạng thái</th>
                <th className="p-2">Thông tin</th>
                <th className="p-2">Xử lý</th>
              </tr>
            </thead>
            <tbody>{operationItems.map((item) => <tr key={item.id} className="border-b last:border-0">
              <td className="p-2">{item.user?.username || item.user?.email || item.user?.id || "—"}</td>
              <td className="p-2 font-mono">{item.proxy ? `${item.proxy.ip}:${item.proxy.port}` : "—"}</td>
              <td className="p-2">{item.action === "renew" ? "Gia hạn" : item.action === "change_type" ? "Đổi giao thức" : "Đổi đăng nhập"}</td>
              <td className="p-2">
                <p>Giữ: {fmt(item.reservedAmount)}</p>
                <p className="text-xs text-muted-foreground">Thu: {fmt(item.chargedAmount)} · Provider: {item.providerChargedVnd == null ? "chưa rõ" : fmt(item.providerChargedVnd)}</p>
              </td>
              <td className="p-2">
                <Badge variant={item.status === "completed" ? "default" : item.status === "failed" ? "destructive" : "secondary"}>{item.status}</Badge>
              </td>
              <td className="max-w-[260px] p-2 text-xs text-muted-foreground">{item.message || "—"}</td>
              <td className="p-2">
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={refreshOperation.isPending} onClick={() => refreshOperation.mutate({ operationId: item.id })}>Đồng bộ</Button>{item.status !== "completed" && item.status !== "failed" && (item.status !== "processing" || now - new Date(item.updatedAt).getTime() >= 10 * 60 * 1000) ? <Button size="sm" disabled={reconcileOperationCompleted.isPending} onClick={() => confirmOperationCompleted(item.id)}>Xác nhận đã thực hiện</Button> : null}{item.status !== "completed" && item.status !== "failed" && (item.status !== "processing" || now - new Date(item.updatedAt).getTime() >= 10 * 60 * 1000) && (item.paymentStatus === "reserved" || item.paymentStatus === "not_required" || item.paymentStatus === "reservation_pending") ? <Button size="sm" variant="destructive" disabled={reconcileOperation.isPending} onClick={() => confirmOperationFailure(item.id)}>Xác nhận lỗi</Button> : null}{item.status === "processing" && now - new Date(item.updatedAt).getTime() < 10 * 60 * 1000 ? <span className="self-center text-xs text-muted-foreground">Đang xử lý; chưa đến thời gian đối soát</span> : null}</div>
              </td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="py-8 text-center text-sm text-muted-foreground">Không có thao tác cần theo dõi.</p>}
      </CardContent>
    </Card>) : null}
  </div>)
}

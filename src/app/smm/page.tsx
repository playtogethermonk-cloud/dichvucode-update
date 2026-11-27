"use client"
import { useRef, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import Link from "next/link"
import { SmmUtmConsent } from "@/components/smm/SmmUtmConsent"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"
import { useSmmLocale } from "@/components/smm/SmmLocaleProvider"
import { formatDisplayConversion, type SmmDisplayCurrency } from "@/lib/smm/currency"

const money = (v: number) => new Intl.NumberFormat("vi-VN").format(v) + "đ"
export default function SmmCatalogPage() {
  const trpc = useTRPC()
  const { t } = useSmmLocale()
  const live = useQuery(trpc.smmLive.status.queryOptions())
  const checkout = useMutation(trpc.smmLive.placeOrder.mutationOptions())
  const myOrders = useQuery({ ...trpc.smmLive.orders.queryOptions(), enabled: live.data?.checkoutEnabled === true })
  const [targetLink, setTargetLink] = useState("")
  const keyRef = useRef<string | null>(null)
  const [purchaseResult, setPurchaseResult] = useState<{ orderId: string; status: string } | null>(null)
  function resetPurchase() { keyRef.current = null; setPurchaseResult(null); checkout.reset() }
  function startPurchase() {
    if (!active || !quote || !targetLink.trim() || !live.data?.checkoutEnabled || cleanCoupon) return
    keyRef.current ??= crypto.randomUUID()
    checkout.mutate({ serviceId: active.id, targetLink, quantity,
      expectedTotalVnd: quote.totalVnd, clientIdempotencyKey: keyRef.current },
      { onSuccess: result => setPurchaseResult({ orderId: result.orderId, status: result.status }) })
  }
  const { data: info, error: infoError } = useQuery(trpc.smm.info.queryOptions())
  const { data: services = [], isLoading, error } = useQuery({ ...trpc.smm.catalog.queryOptions(), enabled: Boolean(info && info.mode !== "disabled") })
  const [selected, setSelected] = useState("")
  const rates = useQuery({ ...trpc.smm.displayRates.queryOptions(), enabled: Boolean(info && info.mode !== "disabled") })
  const [displayCurrency, setDisplayCurrency] = useState("VND")
  const selectedRate = rates.data?.find(r => r.currency === displayCurrency && r.enabled)
  const displayEquivalent = (v: number): string | null => selectedRate
    ? formatDisplayConversion(v, selectedRate.currency as SmmDisplayCurrency, selectedRate.fxVndPerCurrency) : null
  const [quantity, setQuantity] = useState(1000)
  const [couponCode, setCouponCode] = useState("")
  const cleanCoupon = couponCode.trim().toUpperCase()
  const couponValid = cleanCoupon.length === 0 || /^[A-Z0-9_-]{3,32}$/.test(cleanCoupon)
  const active = services.find(s => s.id === selected)
  const { data: quote, error: quoteError } = useQuery({
    ...trpc.smm.quote.queryOptions({ serviceId: selected || "000000000000000000000000", quantity, couponCode: cleanCoupon || undefined }),
    enabled: Boolean(active && couponValid && Number.isSafeInteger(quantity) && quantity >= active.min && quantity <= active.max),
  })
  return <MarketAppFrame>
    <main className="mx-auto max-w-5xl space-y-6 p-4">
      <SmmUtmConsent />
      <MarketHeading title={t("catalog.title")} subtitle={t("catalog.subtitle")} />
      {infoError && <p role="alert" className="rounded-lg border p-4 text-destructive">{infoError.message}</p>}
      {info?.mode === "disabled" ? <div className="rounded-xl border p-5">{t("catalog.disabled")}</div> : <>
        <p className="rounded-lg border p-3 text-sm">Chế độ: <strong>{info?.mode === "mock" ? t("catalog.mock") : t("catalog.live")}</strong>. <strong>{live.data?.checkoutEnabled ? "Đặt đơn live" : t("catalog.readOnly")}</strong></p>
        {error && <p role="alert" className="text-destructive">{error.message}</p>}
        <label className="block text-sm">{t("catalog.currency")}
          <select value={displayCurrency} onChange={e=>setDisplayCurrency(e.target.value)} className="ml-2 rounded border bg-background px-3 py-2">
            <option value="VND">VND</option>{rates.data?.map(r => <option key={r.currency} value={r.currency}>{r.currency}</option>)}
          </select>
        </label>
        {isLoading ? <p>{t("catalog.loading")}</p> : !services.length ? <p>{t("catalog.empty")}</p> :
          <div className="grid gap-4 md:grid-cols-2">{services.map(s => <button key={s.id} type="button" onClick={() => { setSelected(s.id); setQuantity(s.min); setCouponCode(""); resetPurchase() }}
            className={`rounded-xl border p-4 text-left transition-colors hover:border-primary ${selected === s.id ? "border-primary" : ""}`}>
            <strong className="block">{s.name}</strong><span className="block text-sm text-muted-foreground">{s.type} · {s.min}–{s.max} · {money(s.priceVndPer1000)}/1.000</span>
          </button>)}</div>}
        {active && <section className="space-y-3 rounded-xl border p-4">
          <h2 className="text-lg font-semibold">{t("catalog.quote")}: {active.name}</h2>
          <label className="block text-sm">{t("catalog.quantity")}
            <input type="number" min={active.min} max={active.max} value={quantity} onChange={e => { setQuantity(Number(e.target.value)); resetPurchase() }} className="mt-1 w-full rounded-md border bg-background px-3 py-2" />
          </label>
          <label className="block text-sm">{t("catalog.coupon")}
            <input type="text" maxLength={32} autoComplete="off" value={couponCode}
              onChange={e => { setCouponCode(e.target.value); resetPurchase() }} placeholder="Nhập mã giảm giá SMM"
              className="mt-1 w-full rounded-md border bg-background px-3 py-2" />
          </label>
          {!couponValid && <p role="alert" className="text-sm text-destructive">Mã chỉ gồm 3–32 ký tự chữ, số, gạch nối hoặc gạch dưới.</p>}
          {quoteError && <p role="alert" className="text-sm text-destructive">{quoteError.message}</p>}
          {quote && <div className="space-y-1" aria-live="polite">
            {quote.appliedCoupon && <p className="text-sm">Giá gốc: {money(quote.originalVnd)} · Mã {quote.appliedCoupon} giảm {money(quote.discountVnd)}</p>}
            <p className="font-semibold">{t("catalog.price")}: {money(quote.totalVnd)} · Hạng {quote.pricingTier} (chưa chốt giá)</p>
            {displayEquivalent(quote.totalVnd) && <p className="text-sm">Quy đổi tham khảo: {displayEquivalent(quote.totalVnd)}</p>}
          </div>}
          <label className="block text-sm">Liên kết đích (HTTPS)
            <input type="url" value={targetLink} onChange={e => { setTargetLink(e.target.value); resetPurchase() }}
              placeholder="https://..." autoComplete="off" maxLength={2048}
              className="mt-1 w-full rounded-md border bg-background px-3 py-2" />
          </label>
          {live.data?.checkoutEnabled ? <>
            {cleanCoupon && <p className="text-sm text-amber-700">Mã giảm giá chưa được hỗ trợ cho thanh toán live; hãy xóa mã trước khi đặt.</p>}
            <button type="button" onClick={startPurchase} disabled={checkout.isPending || !targetLink.trim() || !quote || Boolean(cleanCoupon) || Boolean(purchaseResult)}
              className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">
              {checkout.isPending ? "Đang giữ tiền và tạo đơn..." : "Đặt đơn thật bằng ví VNHOST"}
            </button>
            {checkout.error && <p role="alert" className="text-sm text-destructive">{checkout.error.message}. Nếu chưa rõ kết quả, hãy thử lại mà không đổi yêu cầu.</p>}
            {purchaseResult && <div role="status" className="rounded-md border p-3 text-sm">
              Đã tạo đơn {purchaseResult.orderId} · {purchaseResult.status}. Đơn chờ worker gửi NCC; khoản tiền đang được giữ an toàn.
              <button type="button" className="ml-3 underline" onClick={resetPurchase}>Tạo đơn khác</button>
            </div>}
          </> : <p className="rounded border p-3 text-sm text-muted-foreground">
            Thanh toán live cần cấu hình đầy đủ NCC, MongoDB replica set, migration và secret worker; hệ thống không tạo đơn giả.
          </p>}
        </section>}
      </>}
      {live.data?.checkoutEnabled && <section className="rounded-xl border p-4 text-sm space-y-2">
        <h2 className="font-semibold">30 đơn SMM gần nhất</h2>
        <button type="button" onClick={() => myOrders.refetch()} disabled={myOrders.isFetching} className="rounded border px-3 py-1">Cập nhật trạng thái</button>
        {myOrders.error && <p role="alert" className="text-destructive">{myOrders.error.message}</p>}
        {!myOrders.data?.length && <p>Chưa có đơn đặt thành công.</p>}
        {myOrders.data?.map(order => <div key={order.orderId} className="rounded border p-2">
          <p>#{order.orderId.slice(-8)} · <strong>{order.status}</strong> · Đã thanh toán: {money(order.chargedVnd)} · Giữ tiền: {money(order.reservedVnd - order.chargedVnd)}</p>
          <p>Trạng thái NCC: {order.lastProviderStatus ?? "Chưa có"} {order.pollPausedForReview ? "· Đang đối soát thủ công" : ""}</p>
          {order.upstreamOrderId && <p>Mã NCC: {order.upstreamOrderId}</p>}
        </div>)}
      </section>}
      <nav className="flex gap-3 text-sm"><Link href="/smm/aftercare" className="underline">Yêu cầu hủy / Refill</Link><Link href="/smm/plan" className="underline">{t("catalog.toPlan")}</Link><Link href="/smm/api" className="underline">{t("catalog.toApi")}</Link><Link href="/smm/notifications" className="underline">Tùy chọn Email / Telegram</Link><Link href="/smm/assistant" className="underline">{t("catalog.toAi")}</Link><Link href="/dashboard" className="underline">{t("catalog.toBack")}</Link></nav>
    </main>
  </MarketAppFrame>
}

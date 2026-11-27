"use client"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketCartItem, readMarketCart, writeMarketCart, maxMarketCartQuantity } from "@/lib/market-cart-client"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function MarketCartPage() {
  const trpc = useTRPC(), router = useRouter(), [items, setItems] = useState<MarketCartItem[]>([]), [notice, setNotice] = useState(""),
    [voucherCode, setVoucherCode] = useState("")
  const requestKey = useRef<string | null>(null)
  useEffect(() => {
    const sync = () => setItems(readMarketCart())
    sync()
    window.addEventListener("market-cart-update", sync)
    return () => window.removeEventListener("market-cart-update", sync)
  }, [])
  const funnel = useMutation(trpc.marketplaceAnalytics.recordFunnelEvent.mutationOptions())
  const checkout = useMutation({ ...trpc.marketplaceCart.checkout.mutationOptions(),  onSuccess: r => { writeMarketCart([]); requestKey.current = null; router.push(`/customer/orders?cart=${encodeURIComponent(r.groupId)}`) }, onError: e => setNotice(e.message)  })
  const update = (id: string, qty: number) => { const next = items.map(x => x.productId === id ? { ...x, quantity: Math.max(1, Math.min(maxMarketCartQuantity(x.deliveryMode), qty)) } : x); setItems(next); writeMarketCart(next); requestKey.current = null }
  const remove = (id: string) => { const next = items.filter(x => x.productId !== id); setItems(next); writeMarketCart(next); requestKey.current = null }
  const sum = items.reduce((n, x) => n + x.unitPrice * x.quantity, 0)
  return <MarketAppFrame>
    <div className="mx-auto max-w-4xl space-y-5">
      <MarketHeading title="Giỏ hàng Marketplace" subtitle="Thanh toán chung, giao hàng và quyết toán độc lập theo từng gian hàng." />
      {items.length === 0 ? <div className="rounded-2xl border bg-card p-8 text-center">
        <p>Giỏ hàng đang trống</p>
        <Link href="/marketplace" className="mt-4 inline-block text-primary underline">Khám phá tài nguyên MMO</Link>
      </div> : <>
        <div className="space-y-3">{items.map(x => <div key={x.productId} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
          <div className="min-w-0 flex-1">
            <Link href={`/marketplace/product/${x.slug}`} className="break-words font-semibold text-primary">{x.name}</Link>
            <p className="mt-1 text-xs text-muted-foreground">{x.shop} · {x.deliveryMode}</p>
            <p className="mt-2 font-bold">{money(x.unitPrice)}</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs" htmlFor={`quantity-${x.productId}`}>SL</label>
            <input id={`quantity-${x.productId}`} type="number" min="1" max={maxMarketCartQuantity(x.deliveryMode)} value={x.quantity} onChange={e => update(x.productId, Number(e.target.value) || 1)} className="w-20 rounded-lg border bg-background px-2 py-2 text-sm" />
            <button onClick={() => remove(x.productId)} className="rounded-lg border border-red-300 px-3 py-2 text-xs text-red-700">Xóa</button>
          </div>
        </div>)}</div>
        <div className="rounded-2xl border bg-card p-5">
          <div className="flex justify-between font-semibold">
            <span>Tổng giỏ hàng (theo giá hiện khi thêm)</span>
            <span>{money(sum)}</span>
          </div>
          <label className="mt-4 block text-sm">Voucher Seller (nếu có)<input maxLength={24} value={voucherCode} onChange={e => { setVoucherCode(e.target.value.toUpperCase()); requestKey.current = null }} placeholder="Nhập mã giảm giá của một gian hàng" className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" />
          </label>
          <p className="mt-1 text-xs text-muted-foreground">Voucher chỉ áp dụng cho một gian hàng Seller và được tính lại an toàn tại checkout; tổng trên màn hình chưa trừ voucher.</p>
          <p className="mt-3 text-xs text-muted-foreground">Giá và khả năng cung cấp sẽ được backend kiểm tra lại khi thanh toán. Nếu một sản phẩm hết hàng, toàn bộ checkout sẽ thất bại và không trừ tiền.</p>{notice && <p role="alert" className="mt-3 text-sm text-red-600">{notice}</p>}<button disabled={checkout.isPending} onClick={() => {
            setNotice("")
            requestKey.current ||= crypto.randomUUID()
            for (const i of items) {
              void funnel.mutateAsync({ productId: i.productId, kind: "CHECKOUT_START" }).catch(() => { })
            }
            checkout.mutate({ idempotencyKey: requestKey.current, voucherCode: voucherCode.trim() || undefined, items: items.map(x => ({ productId: x.productId, quantity: x.quantity })) })
          }} className="mt-4 w-full rounded-xl bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-50">{checkout.isPending ? "Đang thanh toán..." : "Thanh toán toàn bộ bằng ví VNHost"}</button>
        </div></>}
    </div>
  </MarketAppFrame>
}

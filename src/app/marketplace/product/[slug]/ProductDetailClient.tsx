"use client"
import { MarketProductReviews } from "@/components/marketplace/product-reviews"
import { V4ProductActions } from "@/components/marketplace/v4-product-actions"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { addMarketCart } from "@/lib/market-cart-client"
import { PackageCheck, ShieldCheck, Store, Clock3 } from "lucide-react"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function ProductDetailClient() {
  const { slug } = useParams<{
    slug: string
  }>(), trpc = useTRPC(), router = useRouter(), qc = useQueryClient()
  const { data: p, isLoading } = useQuery(trpc.marketplace.detail.queryOptions({ slug }))
  const { data: flags } = useQuery(trpc.marketplaceConfig.public.queryOptions())
  const [quantity, setQuantity] = useState(1), [error, setError] = useState("")
  const [question, setQuestion] = useState(""), [notice, setNotice] = useState("")
  const { data: features } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: questions } = useQuery({
    ...trpc.marketplaceExtensions.questions.queryOptions({ productId: p?.id || "000000000000000000000000" }),
    enabled: !!p
  })
  const { data: variants } = useQuery({ ...trpc.marketplace.variations.queryOptions({ productId: p?.id || "000000000000000000000000" }), enabled: !!p })
  const favorite = useMutation(trpc.marketplaceExtensions.toggleFavorite.mutationOptions({
    onSuccess: () => setNotice("Đã lưu sản phẩm vào danh sách yêu thích."),
    onError: e => setNotice(e.message)
  }))
  const ask = useMutation(trpc.marketplaceExtensions.askQuestion.mutationOptions({
    onSuccess: async () => {
      setQuestion("")
      setNotice("Đã gửi câu hỏi tới gian hàng.")
      if (p)
        await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.questions.queryKey({ productId: p.id }) })
    }, onError: e => setNotice(e.message)
  }))
  const watch = useMutation(trpc.marketplaceExtensions.watchRestock.mutationOptions({
    onSuccess: () => setNotice("Đã đăng ký nhận thông báo khi có hàng."),
    onError: e => setNotice(e.message)
  }))
  const seenProduct = useRef<string | null>(null)
  const recordView = useMutation(trpc.marketplaceAnalytics.recordProductView.mutationOptions())
  const recordFunnel = useMutation(trpc.marketplaceAnalytics.recordFunnelEvent.mutationOptions())
  useEffect(() => {
    if (p?.id && seenProduct.current !== p.id && typeof document !== "undefined" && /(?:^|;\s*)auth=1(?:;|$)/.test(document.cookie)) {
      seenProduct.current = p.id
      recordView.mutate({ productId: p.id })
    }
  }, [p?.id])
  const checkoutKey = useRef<string | null>(null)
  const checkout = useMutation({ ...trpc.marketplace.checkout.mutationOptions(),  onSuccess: r => { checkoutKey.current = null; router.push(`/customer/orders/${r.orderId}`) }, onError: e => setError(e.message)  })
  if (isLoading)
    return <p>Đang tải sản phẩm...</p>
  if (!p)
    return <div className="rounded-2xl border bg-card p-8 text-center">
      <h1 className="text-xl font-bold">Sản phẩm không tồn tại hoặc đã tạm ngừng</h1>
      <Link className="mt-3 inline-block text-primary underline" href="/marketplace">Về chợ MMO</Link>
    </div>
  const quantityLimit = p.deliveryMode === "MANUAL" ? 500 : p.deliveryMode === "INSTANT_STOCK" ? 50 : 20
  const unavailable = p.deliveryMode === "INSTANT_STOCK" && p.available < quantity
  const api = p.deliveryMode === "SUPPLIER_API"
  const salesPaused = p.acceptingOrders === false || (!!flags && (!flags.marketplaceEnabled || (p.store.ownerType === "SYSTEM" ? !flags.officialSalesEnabled || (api && !flags.adminApiPurchasesEnabled) : !flags.sellerSalesEnabled)))
  return <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.9fr)]">
    <nav aria-label="Đường dẫn điều hướng" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground lg:col-span-2">
      <Link href="/dashboard" className="hover:text-primary">Dashboard</Link>
      <span>/</span>
      <Link href={p.store.ownerType === "SYSTEM" ? "/marketplace" : "/shops"} className="hover:text-primary">{p.store.ownerType === "SYSTEM" ? "Mua tài nguyên" : "Khám phá gian hàng"}</Link>
      <span>/</span>
      <span className="max-w-xs truncate text-foreground" aria-current="page">{p.name}</span>
    </nav>
    <div className="space-y-5">
      <div className="grid aspect-[5/3] place-items-center overflow-hidden rounded-3xl border bg-muted text-muted-foreground">{p.imageUrl ? <a href={p.imageUrl} target="_blank" rel="noopener noreferrer" aria-label="Phóng to ảnh sản phẩm" className="flex h-full w-full items-center justify-center">
        <img src={p.imageUrl} alt={p.name} className="max-h-full w-full object-contain" />
      </a> : <PackageCheck size={84} strokeWidth={1.2} />}</div>
      <div className="rounded-2xl border bg-card p-5 dark:bg-card">
        <h2 className="font-bold">Thông tin sản phẩm</h2>
        <p className="mt-3 whitespace-pre-line break-words text-sm leading-7 text-muted-foreground dark:text-foreground">{p.description}</p>
      </div>
    </div>
    <div className="min-w-0 space-y-5">
      <div className="rounded-2xl border bg-card p-5 shadow-sm dark:bg-card sm:p-7">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-primary">{p.category}</p>
        <h1 className="text-2xl font-extrabold leading-snug sm:text-3xl">{p.name}</h1>
        <p className="mt-5 text-3xl font-black text-primary">{money(p.price)}</p>
        <Link href={`/shop/${p.store.slug}`} className="mt-5 flex items-center gap-2 rounded-xl bg-muted/40 p-3 text-sm font-semibold text-foreground dark:bg-accent dark:text-foreground">
          <Store size={19} className="text-primary" />{p.store.name}</Link>
        <div className="mt-5 flex items-center gap-2 text-sm text-muted-foreground dark:text-muted-foreground">{p.deliveryMode === "MANUAL" ? <Clock3 size={18} /> : <PackageCheck size={18} />} {p.deliveryMode === "MANUAL" ? "Seller giao thủ công sau khi đặt hàng" : p.deliveryMode === "SUPPLIER_API" ? "Nhà cung cấp API VNHost" : "Giao ngay từ kho"}</div>
        {p.deliveryMode === "INSTANT_STOCK" && <p className="mt-2 text-sm text-muted-foreground">Kho khả dụng: {p.available}</p>}
        {variants && variants.length > 1 && <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold">Các phiên bản cùng sản phẩm</p>
          <div className="flex flex-wrap gap-2">{variants.map(v => <Link key={v.id} href={`/marketplace/product/${v.slug}`} className={`rounded-lg border px-3 py-2 text-xs ${v.id === p.id ? "border-primary bg-muted" : "border-border"}`}>{v.label} · {money(v.price)}</Link>)}</div>
        </div>}
        <p className="mt-3 text-xs text-muted-foreground">Bảo hành: {p.warrantyHours ?? 48} giờ kể từ lúc giao (theo điều kiện đơn hàng).</p>
        {p.serviceDurationDays && <p className="mt-2 text-xs text-muted-foreground">Thời hạn dịch vụ đã khai báo: {p.serviceDurationDays} ngày kể từ khi giao hàng. VNHost có thể đề xuất mức hoàn tiền theo tỷ lệ thời gian nếu dịch vụ bị lỗi; chỉ Admin mới quyết định hoàn tiền.</p>}
        {features?.favorites && <button className="mt-3 rounded-lg border px-3 py-2 text-sm" disabled={favorite.isPending} onClick={() => favorite.mutate({ productId: p.id, enabled: true })}>♡ Lưu yêu thích</button>}
        {unavailable && <button className="ml-2 mt-3 rounded-lg border px-3 py-2 text-sm" disabled={watch.isPending} onClick={() => watch.mutate({ productId: p.id, enabled: true })}>Thông báo khi có hàng</button>}
        <div className="mt-5 flex items-center gap-3">
          <label className="text-sm font-semibold" htmlFor="purchase-qty">Số lượng</label>
          <input id="purchase-qty" type="number" min={1} max={quantityLimit} value={quantity} onChange={e => setQuantity(Math.max(1, Math.min(quantityLimit, Number(e.target.value) || 1)))} className="w-24 rounded-xl border bg-background px-3 py-2 text-sm" />
        </div>
        <div className="mt-4 flex items-center justify-between border-t pt-4">
          <span className="text-sm text-muted-foreground">Tổng tiền</span>
          <strong className="text-xl">{money(p.price * quantity)}</strong>
        </div>
        {notice && <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}{error && <p role="alert" className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <button disabled={salesPaused || unavailable || checkout.isPending} onClick={() => { setError(""); checkoutKey.current ||= crypto.randomUUID(); void recordFunnel.mutateAsync({ productId: p.id, kind: "CHECKOUT_START" }).catch(() => { }); checkout.mutate({ productId: p.id, quantity, idempotencyKey: checkoutKey.current }) }} className="mt-5 w-full rounded-xl bg-primary px-4 py-3.5 font-bold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">{salesPaused ? "Kênh bán đang tạm ngừng" : checkout.isPending ? "Đang đặt hàng..." : unavailable ? "Không đủ hàng trong kho" : "Mua bằng ví VNHost"}</button>
        <button disabled={salesPaused || unavailable} onClick={() => {
          try {
            addMarketCart({ productId: p.id, slug: p.slug, name: p.name, unitPrice: p.price, quantity, shop: p.store.name, deliveryMode: p.deliveryMode })
            void recordFunnel.mutateAsync({ productId: p.id, kind: "CART_ADD" }).catch(() => { })
            router.push("/cart")
          }
          catch (e) {
            setError((e as Error).message)
          }
        }} className="mt-3 w-full rounded-xl border border-primary px-4 py-3 font-semibold text-primary disabled:opacity-40">Thêm vào giỏ hàng</button>
        <V4ProductActions productId={p.id} basePrice={p.price} quantity={quantity} deliveryMode={p.deliveryMode} ownerType={p.store.ownerType} available={p.available} disabled={salesPaused} />
        <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs leading-5">
          <p className="font-semibold">Bảo vệ giao dịch VNHost</p>
          <p>Thời gian giữ tiền mặc định 7 ngày (168 giờ) tính từ lúc giao đủ hàng, không phải lúc đặt mua. Thời hạn thực tế được ghi trong đơn của bạn. Buyer có thể khiếu nại trong thời hạn bảo vệ; đơn tranh chấp được giữ để Admin xử lý.</p>
        </div>
        <p className="mt-3 text-center text-xs leading-5 text-muted-foreground">Bạn cần đăng nhập và có đủ số dư. Xem kỹ điều kiện bảo hành, quyền sử dụng và nguồn gốc sản phẩm trước khi thanh toán.</p>
      </div>{features?.productQuestions && <section className="rounded-2xl border bg-card p-4 sm:p-6 lg:col-span-2">
        <h2 className="font-semibold">Hỏi đáp về sản phẩm</h2>{!questions?.length ? <p className="mt-2 text-sm text-muted-foreground">Chưa có câu hỏi nào.</p> : <div className="mt-3 space-y-3">{questions.map(q => <div key={q.id} className="rounded-lg border p-3 text-sm">
          <p className="font-medium">Hỏi: {q.question}</p>{q.answer && <p className="mt-2 text-muted-foreground">Seller: {q.answer}</p>}</div>)}</div>}<form className="mt-4 space-y-2" onSubmit={e => { e.preventDefault(); ask.mutate({ productId: p.id, question }) }}>
          <label htmlFor="market-qna" className="block text-sm font-medium">Đặt câu hỏi công khai (không nhập thông tin riêng tư)</label>
          <textarea id="market-qna" className="w-full rounded-lg border bg-background p-3 text-sm" value={question} onChange={e => setQuestion(e.target.value)} minLength={10} maxLength={800} rows={3} />
          <button className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40" disabled={ask.isPending || question.trim().length < 10}>Gửi câu hỏi</button>
        </form>
      </section>}
      <div className="lg:col-span-2 space-y-3">
        <MarketProductReviews productId={p.id} />
        <Link href={`/community?productId=${p.id}`} className="inline-flex rounded-lg border px-4 py-2 text-sm text-primary hover:bg-muted">Thảo luận cộng đồng về sản phẩm (nếu diễn đàn đang mở)</Link>
      </div>
      <div className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-muted/50 p-4 text-sm text-foreground dark:bg-muted/40 dark:text-muted-foreground">
        <ShieldCheck size={20} className="shrink-0" />
        <span>VNHost lưu trạng thái đơn và tài nguyên giao hàng; đơn gặp lỗi thanh toán sẽ chuyển đối soát.</span>
      </div>
    </div>
  </div>
}

"use client"
import Link from "next/link"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
const money = (n: number) => n.toLocaleString("vi-VN") + "đ"
export function V4ProductActions({ productId, basePrice, quantity, deliveryMode, ownerType, available, disabled }: {
  productId: string
  basePrice: number
  quantity: number
  deliveryMode: string
  ownerType: "SELLER" | "SYSTEM"
  available: number
  disabled: boolean
}) {
  const trpc = useTRPC(), router = useRouter(), checkoutKey = useRef<{
    scope: string
    key: string
  } | null>(null)
  const [note, setNote] = useState(""), [offerPrice, setOfferPrice] = useState(""), [intervalDays, setIntervalDays] = useState("30"),
    [holdId, setHoldId] = useState(""), [notice, setNotice] = useState("")
  const { data: features } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: tiers } = useQuery(trpc.marketplaceV4.wholesaleForProduct.queryOptions({ productId }))
  const propose = useMutation(trpc.marketplaceV4.proposePrice.mutationOptions({
    onSuccess: () => { setNotice("Đã gửi giá đề xuất. Xem và theo dõi tại Trung tâm mua sắm nâng cao."); setOfferPrice("") },
    onError: e => setNotice(e.message)
  }))
  const createRecurring = useMutation(trpc.marketplaceV4.createRecurring.mutationOptions({
    onSuccess: () => setNotice("Đã đăng ký lịch mua. Không tự trừ ví; bạn sẽ xác nhận mỗi kỳ."),
    onError: e => setNotice(e.message)
  }))
  const hold = useMutation(trpc.marketplaceV4.holdStock.mutationOptions({ onSuccess: r => { setHoldId(r.id); setNotice(`Đã giữ hàng đến ${new Date(r.expiresAt).toLocaleTimeString("vi-VN")}. Chọn thanh toán hàng giữ bên dưới.`) }, onError: e => setNotice(e.message) }))
  const checkout = useMutation({ ...trpc.marketplaceCart.checkout.mutationOptions(),  onSuccess: r => { checkoutKey.current = null; router.push(`/customer/orders?cart=${encodeURIComponent(r.groupId)}`) }, onError: e => setNotice(e.message)  })
  const tierPrice = tiers?.reduce((value, t) => quantity >= t.minQuantity ? t.unitPrice : value, basePrice) ?? basePrice
  const isSeller = ownerType === "SELLER" && deliveryMode !== "SUPPLIER_API"
  if (!features?.wholesale && !features?.negotiations && !features?.stockReservations && !features?.recurringPurchases)
    return null
  return <Card className="mt-5">
    <CardHeader>
      <CardTitle className="text-base">Mua sỉ và công cụ giao dịch</CardTitle>
    </CardHeader>
    <CardContent className="space-y-4 text-sm">
      {features?.wholesale && isSeller && !!tiers?.length && <div className="rounded-lg border bg-muted/30 p-3">
        <strong>Giá sỉ theo số lượng</strong>
        <p className="text-muted-foreground">{tiers.map(t => `Từ ${t.minQuantity}: ${money(t.unitPrice)}`).join(" · ")}</p>
        <p className="mt-1">Đơn giá dự kiến cho {quantity} đơn vị: <strong>{money(tierPrice)}</strong>
        </p>
        <p className="text-xs text-muted-foreground">Giá cuối cùng được tính lại trong checkout.</p>
      </div>}
      {features?.buyerRequests && isSeller && <p className="text-xs">
        <Link href="/customer/marketplace" className="text-primary underline">Yêu cầu báo giá mua số lượng lớn</Link> khi bạn muốn số lượng hoặc điều kiện giao đặc biệt.</p>}
      {features?.negotiations && isSeller && <div className="space-y-2 border-t pt-3">
        <strong>Đề xuất giá với Seller</strong>
        <input className="w-full rounded-lg border bg-background p-2" type="number" min={1000} max={basePrice} placeholder="Đơn giá đề xuất (đ)" value={offerPrice} onChange={e => setOfferPrice(e.target.value)} />
        <textarea className="w-full rounded-lg border bg-background p-2" rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="Ghi chú cho Seller (không nhập mật khẩu hoặc thông tin riêng tư)" />
        <Button size="sm" variant="outline" disabled={disabled || propose.isPending || Number(offerPrice) < 1000} onClick={() => propose.mutate({ productId, quantity, unitPrice: Number(offerPrice), message: note })}>Gửi đề xuất giá</Button>
      </div>}
      {features?.stockReservations && deliveryMode === "INSTANT_STOCK" && <div className="space-y-2 border-t pt-3">
        <strong>Giữ kho tối đa 5 phút</strong>
        <p className="text-xs text-muted-foreground">Giữ hàng thực tế từ kho VNHost/Seller, không giữ API nhà cung cấp. Nếu không thanh toán, hệ thống sẽ giải phóng hàng.</p>{!holdId ? <Button size="sm" variant="outline" disabled={disabled || quantity > 50 || available < quantity || hold.isPending} onClick={() => hold.mutate({ productId, quantity })}>Giữ {quantity} tài nguyên</Button> : <Button size="sm" disabled={checkout.isPending} onClick={() => {
          const scope = `${holdId}:${quantity}`
          if (checkoutKey.current?.scope !== scope)
            checkoutKey.current = { scope, key: crypto.randomUUID() }
          checkout.mutate({ idempotencyKey: checkoutKey.current.key, items: [{ productId, quantity }], reservationId: holdId })
        }}>Thanh toán tài nguyên đã giữ</Button>}</div>}
      {features?.recurringPurchases && <div className="space-y-2 border-t pt-3">
        <strong>Nhắc mua lại theo lịch</strong>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="recurring-days" className="text-xs">Chu kỳ (ngày)</label>
          <input id="recurring-days" className="w-24 rounded-lg border bg-background p-2" type="number" min={1} max={365} value={intervalDays} onChange={e => setIntervalDays(e.target.value)} />
          <Button size="sm" variant="outline" disabled={disabled || createRecurring.isPending} onClick={() => createRecurring.mutate({ productId, quantity: Math.min(quantity, 50), intervalDays: Number(intervalDays) })}>Tạo lịch nhắc</Button>
        </div>
        <p className="text-xs text-muted-foreground">Không tự trừ tiền; mỗi kỳ bạn tự xác nhận giá hiện tại và thanh toán.</p>
      </div>}
      {notice && <p role="status" className="rounded-lg border bg-muted p-2 text-sm">{notice}</p>}
      <Link href="/customer/marketplace/v4" className="inline-block text-sm text-primary underline">Quản lý thương lượng, lịch mua, hàng giữ và mốc giao</Link>
    </CardContent>
  </Card>
}

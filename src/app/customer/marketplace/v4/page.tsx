"use client"
import Link from "next/link"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
const money = (n: number) => n.toLocaleString("vi-VN") + "đ"
export default function BuyerMarketplaceV4() {
  const trpc = useTRPC(), router = useRouter(), qc = useQueryClient()
  const [notice, setNotice] = useState(""), [counter, setCounter] = useState<Record<string, string>>({})
  const currentCheckoutKey = useRef<{
    scope: string
    key: string
  } | null>(null)
  const { data: offers } = useQuery(trpc.marketplaceV4.myNegotiations.queryOptions())
  const { data: recurring } = useQuery(trpc.marketplaceV4.myRecurring.queryOptions())
  const { data: reservations } = useQuery(trpc.marketplaceV4.myReservations.queryOptions())
  const { data: milestones } = useQuery(trpc.marketplaceV4.buyerMilestones.queryOptions())
  const update = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.myNegotiations.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.myRecurring.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.myReservations.queryKey() }),
      qc.invalidateQueries({ queryKey: trpc.marketplaceV4.buyerMilestones.queryKey() }),
    ])
  }
  const buyerRespond = useMutation(trpc.marketplaceV4.buyerRespond.mutationOptions({
    onSuccess: async () => { setNotice("Đã cập nhật thương lượng."); await update() },
    onError: e => setNotice(e.message)
  }))
  const manageRecurring = useMutation(trpc.marketplaceV4.setRecurringStatus.mutationOptions({
    onSuccess: async () => { setNotice("Đã cập nhật lịch mua."); await update() },
    onError: e => setNotice(e.message)
  }))
  const cancelHold = useMutation(trpc.marketplaceV4.cancelReservation.mutationOptions({
    onSuccess: async () => { setNotice("Đã giải phóng giữ kho."); await update() },
    onError: e => setNotice(e.message)
  }))
  const decideContract = useMutation(trpc.marketplaceV4.buyerDecideMilestones.mutationOptions({
    onSuccess: async () => { setNotice("Đã cập nhật hợp đồng."); await update() },
    onError: e => setNotice(e.message)
  }))
  const checkout = useMutation({ ...trpc.marketplaceCart.checkout.mutationOptions(),  onSuccess: r => { currentCheckoutKey.current = null; router.push(`/customer/orders?cart=${encodeURIComponent(r.groupId)}`) }, onError: e => setNotice(e.message)  })
  const pay = (productId: string, quantity: number, extra: Record<string, string>) => {
    if (!window.confirm("Xác nhận thanh toán bằng ví VNHost với giá được backend tính lại?"))
      return
    const scope = JSON.stringify({ productId, quantity, extra })
    if (currentCheckoutKey.current?.scope !== scope)
      currentCheckoutKey.current = { scope, key: crypto.randomUUID() }
    checkout.mutate({ idempotencyKey: currentCheckoutKey.current.key, items: [{ productId, quantity }], ...extra })
  }
  return <MarketAppFrame>
    <div className="mx-auto max-w-5xl space-y-6">
      <MarketHeading title="Mua sỉ, thương lượng và lịch mua" subtitle="Tất cả thanh toán qua VNHost; lịch mua định kỳ không tự trừ tiền." />
      <Link className="text-sm text-primary underline" href="/customer/marketplace">← Tiện ích mua tài nguyên</Link>
      {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
      <Card>
        <CardHeader>
          <CardTitle>Thương lượng giá của tôi</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">{!offers?.length ? <p className="text-sm text-muted-foreground">Chưa gửi thương lượng nào. Hãy mở trang chi tiết sản phẩm Seller.</p> : offers.map(x => <div className="rounded-lg border p-3 text-sm" key={x.id}>
          <p className="font-medium">{x.quantity} đơn vị · {money(x.unitPrice)}/đơn vị · {x.status}</p>
          <p className="text-xs text-muted-foreground">Hết hạn: {new Date(x.expiresAt).toLocaleString("vi-VN")}</p>
          <p className="whitespace-pre-wrap">{x.message}</p>
          <div className="mt-2 flex flex-wrap gap-2">{x.status === "COUNTERED" && <>
            <Button size="sm" disabled={buyerRespond.isPending} onClick={() => buyerRespond.mutate({ id: x.id, action: "ACCEPT" })}>Chấp nhận giá</Button>
            <input type="number" className="w-36 rounded-md border bg-background p-2" placeholder="Giá trả lại" value={counter[x.id] || ""} onChange={e => setCounter(p => ({ ...p, [x.id]: e.target.value }))} />
            <Button size="sm" variant="outline" disabled={buyerRespond.isPending || Number(counter[x.id]) < 1000} onClick={() => buyerRespond.mutate({ id: x.id, action: "COUNTER", unitPrice: Number(counter[x.id]) })}>Đề xuất lại</Button></>}{x.status === "ACCEPTED" && <Button size="sm" disabled={checkout.isPending} onClick={() => pay(x.productId, x.quantity, { negotiationId: x.id })}>Thanh toán giá đã thống nhất</Button>}{["PENDING", "COUNTERED"].includes(x.status) && <Button size="sm" variant="outline" disabled={buyerRespond.isPending} onClick={() => buyerRespond.mutate({ id: x.id, action: "CANCEL" })}>Hủy thương lượng</Button>}</div>
        </div>)}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Mua hàng định kỳ — cần xác nhận mỗi kỳ</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">{!recurring?.plans.length ? <p className="text-sm text-muted-foreground">Chưa có lịch mua. Tạo lịch ngay tại sản phẩm.</p> : recurring.plans.map(x => <div key={x.id} className="rounded-lg border p-3 text-sm">
          <p>Mỗi {x.intervalDays} ngày · {x.quantity} đơn vị · {x.status}</p>
          <p className="text-xs text-muted-foreground">Kỳ kế tiếp: {new Date(x.nextAt).toLocaleString("vi-VN")}</p>{x.status !== "CANCELLED" && <div className="mt-2 flex gap-2">
            <Button size="sm" variant="outline" disabled={manageRecurring.isPending} onClick={() => manageRecurring.mutate({ id: x.id, status: x.status === "ACTIVE" ? "PAUSED" : "ACTIVE" })}>{x.status === "ACTIVE" ? "Tạm dừng" : "Mở lại"}</Button>
            <Button size="sm" variant="outline" disabled={manageRecurring.isPending} onClick={() => manageRecurring.mutate({ id: x.id, status: "CANCELLED" })}>Hủy lịch</Button>
          </div>}</div>)}
          <h3 className="font-medium">Các kỳ đang chờ Buyer thanh toán</h3>{recurring?.runs.filter(x => x.status === "DUE").length ? recurring.runs.filter(x => x.status === "DUE").map(x => <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
            <span>{new Date(x.dueAt).toLocaleDateString("vi-VN")} · {x.quantity} đơn vị</span>
            <Button size="sm" disabled={checkout.isPending} onClick={() => pay(x.productId, x.quantity, { recurringRunId: x.id })}>Xem giá và thanh toán</Button>
          </div>) : <p className="text-sm text-muted-foreground">Chưa đến kỳ thanh toán nào.</p>}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Giữ kho đang có</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">{!reservations?.length ? <p className="text-sm text-muted-foreground">Không có lượt giữ kho.</p> : reservations.map(x => <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <span>{x.quantity} đơn vị · {x.status} · Hạn: {new Date(x.expiresAt).toLocaleTimeString("vi-VN")}</span>{x.status === "HELD" && <div className="flex gap-2">
            <Button size="sm" disabled={checkout.isPending || new Date(x.expiresAt) <= new Date()} onClick={() => pay(x.productId, x.quantity, { reservationId: x.id })}>Thanh toán hàng giữ</Button>
            <Button size="sm" variant="outline" disabled={cancelHold.isPending} onClick={() => cancelHold.mutate({ id: x.id })}>Giải phóng</Button>
          </div>}</div>)}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Hợp đồng giao dịch theo mốc</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">{!milestones?.length ? <p className="text-sm text-muted-foreground">Chưa có hợp đồng được Seller gửi.</p> : milestones.map(x => <div key={x.id} className="rounded-lg border p-3 text-sm">
          <p className="font-semibold">{x.title} · {x.status}</p>{x.status === "PROPOSED" && <div className="mt-2 flex gap-2">
            <Button size="sm" disabled={decideContract.isPending} onClick={() => decideContract.mutate({ id: x.id, action: "ACCEPT" })}>Chấp nhận hợp đồng</Button>
            <Button size="sm" variant="outline" disabled={decideContract.isPending} onClick={() => decideContract.mutate({ id: x.id, action: "DECLINE" })}>Từ chối</Button>
          </div>}{x.milestones.map(m => <div key={m.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <span>{m.title} · {money(m.amount)}</span>{m.orderId ? <Link className="text-primary underline" href={`/customer/orders/${m.orderId}`}>Xem đơn mốc</Link> : x.status === "ACCEPTED" ? <Button size="sm" disabled={checkout.isPending} onClick={() => pay(x.productId, 1, { milestoneContractId: x.id, milestoneId: m.id })}>Thanh toán mốc</Button> : null}</div>)}</div>)}</CardContent>
      </Card>
    </div>
  </MarketAppFrame>
}

"use client"
import { useClockNow } from "@/hooks/use-clock-now"
import { TrustEvidencePanel } from "@/components/marketplace/trust-evidence-panel"
import { MarketOrderChat } from "@/components/marketplace/order-chat"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useTRPC } from "@/trpc/client"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function MarketOrderDetails() {
  const now = useClockNow()

  const { id } = useParams<{
    id: string
  }>()
  const trpc = useTRPC(), qc = useQueryClient()
  const [reason, setReason] = useState(""), [notice, setNotice] = useState("")
  const [warrantyReason, setWarrantyReason] = useState("")
  const [cancelReason, setCancelReason] = useState("")
  const [stars, setStars] = useState(5), [comment, setComment] = useState("")
  const { data: o, isLoading, error } = useQuery(trpc.marketplace.order.queryOptions({ id }))
  const { data: partial } = useQuery(trpc.marketplace.partialDelivery.queryOptions({ id }))
  const { data: extraFlags } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: warranties } = useQuery(trpc.marketplaceExtensions.myWarranties.queryOptions())
  const matchingWarranty = warranties?.find(w => w.orderId === id)
  const { data: warrantyDetails } = useQuery({ ...trpc.marketplaceExtensions.warrantyDetails.queryOptions({ warrantyId: matchingWarranty?.id || "000000000000000000000000" }), enabled: !!matchingWarranty })
  const warranty = useMutation(trpc.marketplaceExtensions.openWarranty.mutationOptions({ onSuccess: async () => { setNotice("Đã tạo yêu cầu bảo hành."); setWarrantyReason(""); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.myWarranties.queryKey() }) }, onError: e => setNotice(e.message) }))
  const warrantyResponse = useMutation(trpc.marketplaceExtensions.respondWarranty.mutationOptions({ onSuccess: async () => { setNotice("Đã cập nhật phiếu bảo hành."); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.myWarranties.queryKey() }) }, onError: e => setNotice(e.message) }))
  const cancel = useMutation(trpc.marketplace.cancelOverdue.mutationOptions({ onSuccess: async () => { setNotice("Đã hủy đơn quá hạn và giải phóng tiền giữ."); await qc.invalidateQueries({ queryKey: trpc.marketplace.order.queryKey({ id }) }) }, onError: e => setNotice(e.message) }))
  const requestCancel = useMutation(trpc.marketplace.requestCancel.mutationOptions({ onSuccess: async () => { setCancelReason(""); setNotice("Đã hủy đơn chưa giao và giải phóng tiền giữ trong ví. Vui lòng tải lại số dư ví nếu cần."); await qc.invalidateQueries({ queryKey: trpc.marketplace.order.queryKey({ id }) }) }, onError: e => setNotice(e.message) }))
  const confirmReceipt = useMutation(trpc.marketplace.confirmReceipt.mutationOptions({ onSuccess: async () => { setNotice("Đã xác nhận nhận đủ hàng. Tiền vẫn được giữ đến hết thời hạn bảo vệ và bạn có thể khiếu nại trong thời gian đó."); await qc.invalidateQueries({ queryKey: trpc.marketplace.order.queryKey({ id }) }) }, onError: e => setNotice(e.message) }))
  const review = useMutation(trpc.marketplaceTrust.review.mutationOptions({ onSuccess: () => setNotice("Đã gửi đánh giá gian hàng thành công."), onError: e => setNotice(e.message) }))
  const dispute = useMutation(trpc.marketplace.dispute.mutationOptions({ onSuccess: async () => { setNotice("Đã gửi khiếu nại. Tiền đang được giữ để xử lý."); await qc.invalidateQueries({ queryKey: trpc.marketplace.order.queryKey({ id }) }) }, onError: e => setNotice(e.message) }))
  return <MarketAppFrame>
    <div className="mx-auto max-w-3xl">
      <MarketHeading title="Chi tiết đơn hàng MMO" subtitle="Chỉ chủ đơn mới có quyền xem nội dung tài nguyên đã giao." />
      <Link className="mb-5 inline-block text-sm text-primary underline" href="/customer/orders">← Lịch sử mua</Link>
      {isLoading ? <p>Đang tải...</p> : error ? <p role="alert" className="text-red-600">{error.message}</p> : o && <div className="space-y-4 rounded-2xl border bg-card p-4 sm:p-7">
        <h2 className="text-xl font-bold">{o.productName}</h2>
        <p className="break-all text-xs text-muted-foreground">Mã đơn: {o.id}</p>{o.reorderUrl && <Link className="inline-flex rounded-lg border border-border px-3 py-2 text-sm font-medium text-primary hover:bg-accent" href={o.reorderUrl}>Mua lại sản phẩm này (xem giá hiện tại)</Link>}<div className="grid gap-3 border-y py-4 text-sm sm:grid-cols-2">
          <p>Số lượng: <strong>{o.quantity}</strong>
          </p>
          <p>Tổng tiền: <strong>{money(o.total)}</strong>
          </p>{o.releasedAmount > 0 && <p>Giải phóng tiền giữ cho hàng chưa giao: <strong>{money(o.releasedAmount)}</strong>
          </p>}{o.refundedAmount > 0 && <p>Tiền đã hoàn vào ví: <strong>{money(o.refundedAmount)}</strong>
          </p>}<p>Đơn hàng: <strong>{o.status}</strong>
          </p>
          <p>Thanh toán: <strong>{o.paymentStatus}</strong>
          </p>
        </div>{o.recoveryClaim?.status === "PENDING_RECOVERY" && <p role="status" className="rounded-xl border border-border bg-muted p-3 text-sm">Admin đang đối soát khoản hoàn dự kiến {money(o.recoveryClaim.amount)} sau quyết toán. Hiện đã thu hồi {money(o.recoveryClaim.collected)} / {money(o.recoveryClaim.required)} từ phần Seller. <strong>Khoản này chưa được hoàn vào ví</strong>; chỉ khi thu hồi đủ hệ thống mới ghi có.</p>}
        {o.recoveryClaim?.status === "CANCELLED" && <p className="rounded-xl border bg-muted p-3 text-sm">Hồ sơ thu hồi tiền sau quyết toán đã được Admin hủy. Nếu cần hỗ trợ, liên hệ bộ phận xử lý tranh chấp.</p>}
        {notice && <p role="status" className="rounded-xl border bg-muted p-3 text-sm">{notice}</p>}
        {o.canRequestCancel && <section className="space-y-3 rounded-xl border border-destructive/30 p-4">
          <h3 className="font-semibold">Hủy đơn chưa giao</h3>
          <p className="text-xs text-muted-foreground">Chỉ áp dụng đơn Seller giao thủ công chưa bắt đầu xử lý, chưa giao hàng và tiền vẫn đang giữ. Không áp dụng đơn mua qua API nhà cung cấp.</p>
          <textarea value={cancelReason} onChange={e => setCancelReason(e.target.value)} minLength={12} maxLength={1200} rows={3} className="w-full rounded-lg border bg-background p-3 text-sm" placeholder="Lý do hủy (tối thiểu 12 ký tự)" />
          <button disabled={requestCancel.isPending || cancelReason.trim().length < 12} onClick={() => {
            if (window.confirm("Xác nhận hủy đơn chưa giao và giải phóng tiền giữ?"))
              requestCancel.mutate({ id, reason: cancelReason })
          }} className="rounded-lg border border-destructive/40 px-4 py-2 text-sm font-medium text-destructive disabled:opacity-40">Hủy đơn hàng</button>
        </section>}{o.status === "CANCELLING" && <p role="status" className="rounded-lg border p-3 text-sm">Đang xử lý hủy. Vui lòng không gửi yêu cầu nhiều lần.</p>}{o.status === "RECONCILING" && o.cancelRequestedAt && <p role="status" className="rounded-lg border p-3 text-sm">Yêu cầu hủy đang được Admin đối soát; chưa xác nhận hoàn tiền.</p>}{o.status === "CANCELLED" && <p className="rounded-lg border p-3 text-sm">Đã hủy đơn. {o.cancelReason && `Lý do: ${o.cancelReason}`}</p>}
        {o.status === "DELIVERED" && o.reviewDeadlineAt && <section className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">
          <h3 className="font-semibold">Bảo vệ giao dịch · {o.escrowHours} giờ</h3>
          <p className="mt-1">Tiền được giữ đến <strong>{new Date(o.reviewDeadlineAt).toLocaleString("vi-VN")}</strong> sau khi hoàn tất giao hàng. Xác nhận nhận hàng không làm giải ngân sớm.</p>
          {o.receiptAcknowledgedAt && <p className="mt-1 text-muted-foreground">Đã xác nhận nhận đủ hàng lúc {new Date(o.receiptAcknowledgedAt).toLocaleString("vi-VN")}.</p>}
        </section>}
        {o.disputeResolvedAt && <p className="rounded-xl border p-3 text-sm">Admin đã xử lý tranh chấp: {o.disputeResolutionNote}</p>}
        {o.status === "DISPUTED" && <p className="rounded-xl border border-amber-500/40 p-3 text-sm">Đơn đang tranh chấp. Tiền chưa được quyết toán cho Seller.</p>}
        {o.status === "DELIVERED" && o.reviewDeadlineAt && new Date(o.reviewDeadlineAt).getTime() > now && <div className="space-y-3 rounded-xl border p-4">
          <h3 className="font-semibold">Khiếu nại hàng đã giao</h3>
          <textarea minLength={20} maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} rows={3} placeholder="Mô tả lỗi của tài nguyên (ít nhất 20 ký tự)" className="w-full rounded-lg border bg-background p-3 text-sm" />
          <button disabled={reason.trim().length < 20 || dispute.isPending} onClick={() => dispute.mutate({ id, reason })} className="rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-50">Gửi khiếu nại</button>
        </div>}
        {o.status === "DELIVERED" && !o.receiptAcknowledgedAt && <button disabled={confirmReceipt.isPending} onClick={() => {
          if (confirm("Bạn xác nhận đã nhận đủ tài nguyên? Tiền vẫn được giữ đến thời hạn bảo vệ và bạn vẫn có quyền khiếu nại trong thời gian đó."))
            confirmReceipt.mutate({ id })
        }} className="rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-40">Xác nhận nhận đủ hàng</button>}
        {o.status === "COMPLETED" && <section className="space-y-2 rounded-xl border p-4">
          <h3 className="font-semibold">Đánh giá giao dịch đã hoàn tất</h3>
          <label className="block text-sm">Số sao<select value={stars} onChange={e => setStars(Number(e.target.value))} className="ml-3 rounded-lg border bg-background p-2">{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} sao</option>)}</select>
          </label>
          <textarea rows={3} minLength={10} maxLength={1500} value={comment} onChange={e => setComment(e.target.value)} placeholder="Nhận xét (10–1500 ký tự)" className="w-full rounded-lg border bg-background p-3 text-sm" />
          <button disabled={review.isPending || comment.trim().length < 10} onClick={() => review.mutate({ orderId: id, stars, comment })} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50">Gửi đánh giá</button>
        </section>}
        {extraFlags?.warranty && ["DELIVERED", "COMPLETED"].includes(o.status) && o.deliveredAt && o.warrantyHours > 0 && !matchingWarranty && new Date(o.deliveredAt).getTime() + o.warrantyHours * 3600000 > now && <section className="space-y-3 rounded-xl border p-4">
          <h3 className="font-semibold">Yêu cầu bảo hành</h3>
          <p className="text-xs text-muted-foreground">Thời hạn bảo hành tại thời điểm mua: {o.warrantyHours} giờ kể từ lúc giao hàng.</p>
          <textarea className="w-full rounded-lg border bg-background p-3 text-sm" rows={3} maxLength={2000} value={warrantyReason} onChange={e => setWarrantyReason(e.target.value)} placeholder="Mô tả chi tiết lỗi của tài nguyên (ít nhất 20 ký tự)" />
          <button className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40" disabled={warranty.isPending || warrantyReason.trim().length < 20} onClick={() => warranty.mutate({ orderId: id, reason: warrantyReason })}>Yêu cầu bảo hành</button>
        </section>}
        {matchingWarranty && <section className="space-y-3 rounded-xl border p-4">
          <h3 className="font-semibold">Phiếu bảo hành</h3>
          <p className="text-sm">Trạng thái: <strong>{matchingWarranty.status}</strong>
          </p>
          <p className="whitespace-pre-wrap text-sm">{matchingWarranty.reason}</p>{warrantyDetails?.sellerNote && <p className="text-sm">Phản hồi: {warrantyDetails.sellerNote}</p>}{warrantyDetails?.replacement && <div>
            <h4 className="font-semibold">Tài nguyên thay thế</h4>
            <pre className="mt-2 whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-sm">{warrantyDetails.replacement}</pre>
          </div>}{matchingWarranty.status === "REPLACED" && <button className="rounded-lg border px-3 py-2 text-sm" disabled={warrantyResponse.isPending} onClick={() => warrantyResponse.mutate({ warrantyId: matchingWarranty.id, action: "ACCEPT", note: "" })}>Xác nhận tài nguyên thay thế đạt yêu cầu</button>}{["OPEN", "REPLACED", "REJECTED"].includes(matchingWarranty.status) && <button className="rounded-lg border px-3 py-2 text-sm" disabled={warrantyResponse.isPending} onClick={() => {
            if (confirm("Chuyển yêu cầu bảo hành đến Admin kiểm tra?"))
              warrantyResponse.mutate({ warrantyId: matchingWarranty.id, action: "ESCALATE", note: "Yêu cầu Admin hỗ trợ" })
          }}>Yêu cầu Admin can thiệp</button>}</section>}
        {!!o.storePolicySnapshot?.length && <section className="rounded-xl border p-4">
          <h3 className="font-semibold">Chính sách shop tại thời điểm mua</h3>
          <p className="mt-1 text-xs text-muted-foreground">Phiên bản {o.storePolicyVersion} · Lưu trong đơn, không thay đổi khi Seller sửa shop.</p>
          <div className="mt-3 space-y-3">{o.storePolicySnapshot.map((p, i) => <div key={i}>
            <h4 className="text-sm font-medium">{p.title}</h4>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{p.content}</p>
          </div>)}</div>
        </section>}
        {o.productDescription && <section className="rounded-xl border p-4">
          <h3 className="font-semibold">Mô tả tại thời điểm mua</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{o.productDescription}</p>
          <p className="mt-2 text-xs text-muted-foreground">{o.productTerms}</p>
        </section>}
        <MarketOrderChat orderId={id} />
        {(["DELIVERED", "COMPLETED", "DISPUTED"].includes(o.status)) && <TrustEvidencePanel orderId={id} />}
        {partial && partial.delivered > 0 && <section className="space-y-2 rounded-xl border p-4">
          <h3 className="font-semibold">Tài nguyên đã giao từng phần — {partial.delivered}/{partial.total}</h3>
          <p className="text-xs text-muted-foreground">Nội dung đã bàn giao theo đơn thực tế; tiền giữ được thu khi giao đủ hoặc Admin quyết toán phần đã giao. Hãy bảo quản bí mật.</p>{partial.lines.map((line, i) => <pre key={i} className="whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">{i + 1}. {line}</pre>)}</section>}
        {o.delivery ? <section>
          <h3 className="mb-2 font-semibold">Tài nguyên đã nhận</h3>
          <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xl border bg-muted p-4 text-sm select-text">{o.delivery}</pre>
          <p className="mt-3 text-xs text-muted-foreground">Giữ bí mật thông tin tài nguyên. Không chia sẻ ảnh chụp tài khoản hoặc mật khẩu.</p>
        </section> : <p className="rounded-xl bg-muted p-4 text-sm">Đơn chưa có dữ liệu giao hàng. Nếu đang chờ Seller, bạn sẽ nhận hàng tại đây khi được giao. Nếu đang đối soát, vui lòng liên hệ hỗ trợ.</p>}</div>}</div>
  </MarketAppFrame>
}

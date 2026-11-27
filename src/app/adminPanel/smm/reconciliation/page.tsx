"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(value)

/** P45.4: read-only provider evidence and two-admin production financial settlement. */
export default function SmmReconciliationAdminPage() {
  const trpc = useTRPC()
  const [selectedOrderId, setSelectedOrderId] = useState("")
  const [message, setMessage] = useState("")
  const [reviewOrderId, setReviewOrderId] = useState("")
  const [reviewDecision, setReviewDecision] = useState<"PROVIDER_ACCEPTED" | "NO_UPSTREAM_ORDER">("PROVIDER_ACCEPTED")
  const [evidenceRef, setEvidenceRef] = useState("")
  const [reviewUpstreamId, setReviewUpstreamId] = useState("")
  const [terminalOrderId, setTerminalOrderId] = useState("")
  const [terminalObservationId, setTerminalObservationId] = useState("")
  const [terminalRefund, setTerminalRefund] = useState("0")
  const [terminalEvidenceRef, setTerminalEvidenceRef] = useState("")
  const info = useQuery(trpc.adminSmm.info.queryOptions())
  const orders = useQuery(trpc.adminSmm.reconciliationOrders.queryOptions())
  const observations = useQuery({
    ...trpc.adminSmm.reconciliationObservations.queryOptions({ orderId: selectedOrderId || "000000000000000000000000" }),
    enabled: !!selectedOrderId,
  })
  const poll = useMutation(trpc.adminSmm.pollProviderStatus.mutationOptions({
    onSuccess: async result => {
      setSelectedOrderId(result.orderId)
      setMessage(result.decision === "REVIEW"
        ? "Đã lưu bằng chứng; yêu cầu đối soát thủ công trước mọi hoàn tiền hoặc thay đổi đơn."
        : "Đã lưu quan sát NCC (không thay đổi trạng thái đơn hoặc ví).")
      await orders.refetch()
      if (selectedOrderId === result.orderId) await observations.refetch()
    },
  }))
  const liveExceptions = useQuery(trpc.adminSmm.liveExceptions.queryOptions())
  const livePoll = useMutation(trpc.adminSmm.pollLiveProviderStatus.mutationOptions({
    onSuccess: async result => {
      setSelectedOrderId(result.orderId)
      setMessage(result.decision === "REVIEW" ? "NCC cần đối soát thủ công; không tự đổi tiền hoặc trạng thái đơn."
        : "Đã cập nhật quan sát NCC live (không thay đổi ví hoặc trạng thái đơn).")
      await orders.refetch()
      await observations.refetch()
    },
  }))
  const pendingReviews = useQuery(trpc.adminSmm.livePendingReviews.queryOptions())
  const pendingTerminal = useQuery(trpc.adminSmm.livePendingTerminalSettlements.queryOptions())
  const reviewPayload = () => ({ orderId: reviewOrderId.trim(), decision: reviewDecision,
    evidenceRef: evidenceRef.trim(), upstreamOrderId: reviewDecision === "PROVIDER_ACCEPTED" ? reviewUpstreamId.trim() : null })
  const propose = useMutation(trpc.adminSmm.proposeLiveUnknown.mutationOptions({
    onSuccess: async () => { setMessage("Đã lưu đề xuất. Cần admin khác duyệt đúng hồ sơ NCC."); await pendingReviews.refetch() },
  }))
  const approve = useMutation(trpc.adminSmm.approveLiveUnknown.mutationOptions({
    onSuccess: async result => { setMessage(result.action === "HOLD_RELEASED"
      ? "Đã giải phóng khoản giữ trong transaction; không ghi trừ tiền."
      : "Đã lưu ID NCC. Worker chỉ quyết toán giữ tiền, không gửi lại lệnh mua.")
      await pendingReviews.refetch(); await liveExceptions.refetch() },
  }))
  const terminalPayload = () => ({ orderId: terminalOrderId.trim(),
    observationId: terminalObservationId.trim(), refundVnd: Number(terminalRefund),
    evidenceRef: terminalEvidenceRef.trim() })
  const terminalPropose = useMutation(trpc.adminSmm.proposeLiveTerminalSettlement.mutationOptions({
    onSuccess: async () => { setMessage("Đã khóa bằng chứng NCC và số tiền hoàn. Cần admin thứ hai duyệt."); await pendingTerminal.refetch() },
  }))
  const terminalApprove = useMutation(trpc.adminSmm.approveLiveTerminalSettlement.mutationOptions({
    onSuccess: async result => { setMessage(`Đã quyết toán ${result.status}: hoàn ${money(result.refundedVnd)} VND trong transaction.`);
      await pendingTerminal.refetch(); await orders.refetch(); await observations.refetch() },
  }))
  const terminalFormReady = /^[a-f0-9]{24}$/i.test(terminalOrderId) &&
    /^[a-f0-9]{24}$/i.test(terminalObservationId) &&
    /^(0|[1-9][0-9]*)$/.test(terminalRefund) &&
    Number.isSafeInteger(Number(terminalRefund)) && terminalEvidenceRef.length >= 12
  const liveAllowed = info.data?.liveStatusReconciliationEnabled === true
  const allowed = liveAllowed || (info.data?.mode === "live" && info.data?.statusReconciliationEnabled === true)
  return <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
    <header className="space-y-2">
      <h1 className="text-2xl font-semibold">SMM · Đối soát trạng thái NCC</h1>
      <p className="text-sm text-muted-foreground">Quan sát trạng thái NCC và xử lý đơn UNKNOWN có bằng chứng qua hai quản trị viên. Quan sát không đổi tiền; phê duyệt giải phóng khoản giữ có transaction và sổ ví riêng.</p>
      <Link className="text-sm underline" href="/adminPanel/smm">Trở về quản trị SMM</Link>
    </header>
    <p className="rounded border p-3 text-sm" role="status">Worker tự quan sát: <strong>{(info.data?.statusSchedulerEnabled || info.data?.liveStatusReconciliationEnabled) ? "Đã được cho phép bằng cấu hình (cần cron ngoài ứng dụng)" : "Đang tắt"}</strong>. Chỉ đọc, tối đa 5 đơn mỗi lần. Đơn NCC có kết quả bất thường sẽ tạm dừng để admin đối soát; không có thao tác tiền tự động.</p>
    {!allowed && <p role="status" className="rounded border p-3 text-sm">Chức năng truy vấn NCC đang khóa. Cần cấu hình worker đọc NCC: SMM_LIVE_STATUS_POLL_ENABLED=true và SMM_LIVE_STATUS_WORKER_SECRET dài ít nhất 32 ký tự (không tắt checkout).</p>}
    {(orders.error || poll.error || livePoll.error || observations.error) && <p role="alert" className="rounded border border-destructive p-3 text-sm text-destructive">{(orders.error || poll.error || livePoll.error || observations.error)?.message}</p>}
    {message && <p role="status" className="rounded border p-3 text-sm">{message}</p>}
    <section className="space-y-2 rounded-xl border p-4 text-sm">
      <h2 className="font-semibold">Các đơn live cần đối soát thủ công ({liveExceptions.data?.length ?? 0})</h2>
      <p className="text-muted-foreground">CLAIMED bị treo, UNKNOWN, QUARANTINED (dữ liệu đơn/ví lỗi cần điều tra) và lệnh NCC đã chấp nhận nhưng chưa quyết toán. Không tự gửi lại đơn, hoàn tiền hoặc giải phóng khoản giữ.</p>
      {liveExceptions.error && <p role="alert" className="text-destructive">{liveExceptions.error.message}</p>}
      {!liveExceptions.data?.length && <p>Chưa có trường hợp ngoại lệ.</p>}
      {liveExceptions.data?.map(item => <p key={item.id} className="rounded border p-2">#{item.orderId.slice(-8)} · <strong>{item.state}</strong> · {item.unknownReason ?? "Chờ kiểm toán"} {item.upstreamOrderId ? `· NCC ${item.upstreamOrderId}` : ""}</p>)}
    </section>
    <section className="space-y-3 rounded-xl border p-4 text-sm">
      <h2 className="font-semibold">Duyệt UNKNOWN live – bắt buộc hai quản trị viên</h2>
      <p>Chỉ sử dụng khi đã có xác nhận độc lập từ NCC rằng đơn <strong>đã được tạo</strong> hoặc <strong>chắc chắn không được tạo</strong>. Timeout, NCC im lặng hoặc không tìm thấy trong giao diện chưa phải bằng chứng từ chối đơn. Quyết định khác nhau phải điều tra ngoài hệ thống; không tự retry, trừ tiền hay hoàn tiền.</p>
      <p>Hồ sơ đề xuất ({pendingReviews.data?.length ?? 0}) — một admin đề xuất, admin thứ hai nhập lại chính xác cùng quyết định, mã hồ sơ và mã đơn NCC (nếu có).</p>
      {pendingReviews.error && <p role="alert" className="text-destructive">{pendingReviews.error.message}</p>}
      {pendingReviews.data?.map(item => <div key={item.orderId} className="rounded border p-2">
        <p>Đơn <strong>{item.orderId}</strong> · {item.decision} · Hồ sơ {item.evidenceRef}</p>
        <p>Admin đề xuất: {item.proposedBy} · NCC {item.upstreamOrderId ?? "Không có"}</p>
        <button type="button" className="underline" onClick={() => { setReviewOrderId(item.orderId);
          setReviewDecision(item.decision); setEvidenceRef(item.evidenceRef);
          setReviewUpstreamId(item.upstreamOrderId ?? "") }}>Điền lại để duyệt</button>
      </div>)}
      <label className="block">MongoDB order ID
        <input className="mt-1 w-full rounded border bg-background px-3 py-2" value={reviewOrderId}
          onChange={e => setReviewOrderId(e.target.value)} placeholder="24 ký tự hex" />
      </label>
      <label className="block">Quyết định từ bằng chứng NCC
        <select className="mt-1 w-full rounded border bg-background px-3 py-2" value={reviewDecision}
          onChange={e => setReviewDecision(e.target.value as "PROVIDER_ACCEPTED" | "NO_UPSTREAM_ORDER")}>
          <option value="PROVIDER_ACCEPTED">NCC xác nhận ĐÃ tạo đơn (giữ tiền để CAPTURE)</option>
          <option value="NO_UPSTREAM_ORDER">NCC xác nhận KHÔNG tạo đơn (giải phóng RESERVE)</option>
        </select>
      </label>
      <label className="block">Mã hồ sơ NCC độc lập (12–160 ký tự)
        <input className="mt-1 w-full rounded border bg-background px-3 py-2" value={evidenceRef}
          onChange={e => setEvidenceRef(e.target.value)} placeholder="NCC-CASE-2026-000123" />
      </label>
      {reviewDecision === "PROVIDER_ACCEPTED" && <label className="block">Mã đơn NCC xác nhận
        <input className="mt-1 w-full rounded border bg-background px-3 py-2" value={reviewUpstreamId}
          onChange={e => setReviewUpstreamId(e.target.value)} placeholder="Mã đơn do NCC cấp" />
      </label>}
      {(propose.error || approve.error) && <p role="alert" className="text-destructive">{(propose.error || approve.error)?.message}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded border px-3 py-2 disabled:opacity-50"
          disabled={!/^[a-f0-9]{24}$/i.test(reviewOrderId) || evidenceRef.trim().length < 12 || propose.isPending || approve.isPending}
          onClick={() => propose.mutate(reviewPayload())}>Admin 1: Khóa hồ sơ</button>
        <button type="button" className="rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50"
          disabled={!/^[a-f0-9]{24}$/i.test(reviewOrderId) || evidenceRef.trim().length < 12 || propose.isPending || approve.isPending}
          onClick={() => approve.mutate(reviewPayload())}>Admin 2: Duyệt và quyết toán</button>
      </div>
      <p className="text-muted-foreground">Yêu cầu MongoDB replica set, unique index, hai tài khoản admin khác nhau và khoản giữ ví hợp lệ. Bản duyệt ACCEPTED chỉ ghi mã NCC; worker hoàn tất CAPTURE không gửi NCC lần nữa.</p>
    </section>
    <section className="space-y-3 rounded-xl border p-4 text-sm">
      <h2 className="font-semibold">P45.4 · Quyết toán đơn đã CAPTURE (2 admin)</h2>
      <p>Áp dụng cho kết quả NCC COMPLETED, PARTIAL, CANCELED, FAILED đã được quan sát và cần REVIEW. Số hoàn phải có bằng chứng nhà cung cấp thực, được hai quản trị viên kiểm tra. COMPLETED hoàn 0 VND, PARTIAL hoàn một phần, CANCELED/FAILED hoàn toàn bộ; không tự suy ra từ số lượng remains.</p>
      <p>Hồ sơ chờ duyệt: {pendingTerminal.data?.length ?? 0}. Admin duyệt phải là tài khoản khác admin đề xuất.</p>
      {pendingTerminal.error && <p role="alert" className="text-destructive">{pendingTerminal.error.message}</p>}
      {pendingTerminal.data?.map(item => <div key={item.orderId} className="rounded border p-2">
        <p>Đơn {item.orderId} · NCC {item.upstreamStatus} · Hoàn {money(item.refundVnd)} VND · {item.evidenceRef}</p>
        <p>Đề xuất bởi {item.proposedBy}</p>
        <button className="underline" type="button" onClick={() => {
          setTerminalOrderId(item.orderId); setTerminalObservationId(item.observationId);
          setTerminalRefund(String(item.refundVnd)); setTerminalEvidenceRef(item.evidenceRef)
        }}>Điền hồ sơ đã khóa để admin khác duyệt</button>
      </div>)}
      <label className="block">MongoDB order ID
        <input className="mt-1 w-full rounded border bg-background px-3 py-2" value={terminalOrderId}
          onChange={e => setTerminalOrderId(e.target.value)} placeholder="24 ký tự hex" />
      </label>
      <label className="block">MongoDB observation ID (chọn từ lịch sử NCC ở dưới)
        <input className="mt-1 w-full rounded border bg-background px-3 py-2" value={terminalObservationId}
          onChange={e => setTerminalObservationId(e.target.value)} placeholder="24 ký tự hex" />
      </label>
      <label className="block">Số tiền hoàn cho khách (VND)
        <input type="number" min="0" step="1" className="mt-1 w-full rounded border bg-background px-3 py-2"
          value={terminalRefund} onChange={e => setTerminalRefund(e.target.value)} />
      </label>
      <label className="block">Mã hồ sơ NCC xác nhận hoàn tiền (12–160 ký tự)
        <input className="mt-1 w-full rounded border bg-background px-3 py-2" value={terminalEvidenceRef}
          onChange={e => setTerminalEvidenceRef(e.target.value)} placeholder="NCC-REFUND-CASE-2026-000123" />
      </label>
      {(terminalPropose.error || terminalApprove.error) && <p role="alert" className="text-destructive">{(terminalPropose.error || terminalApprove.error)?.message}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded border px-3 py-2 disabled:opacity-50"
          disabled={!terminalFormReady || terminalPropose.isPending || terminalApprove.isPending}
          onClick={() => terminalPropose.mutate(terminalPayload())}>Admin 1: Khóa bằng chứng/số hoàn</button>
        <button type="button" className="rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50"
          disabled={!terminalFormReady || terminalPropose.isPending || terminalApprove.isPending}
          onClick={() => terminalApprove.mutate(terminalPayload())}>Admin 2: Duyệt và hoàn tiền</button>
      </div>
    </section>
    <section className="space-y-3">
      <h2 className="font-medium">Đơn có mã NCC ({orders.data?.length ?? 0}, tối đa 40)</h2>
      {!orders.data?.length && <p className="text-sm text-muted-foreground">Chưa có đơn hợp lệ để đối soát, hoặc dữ liệu chưa tải xong.</p>}
      {orders.data?.map(order => <article key={order.id} className="rounded-xl border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="font-medium">Đơn #{order.id.slice(-8)} · NCC #{order.upstreamOrderId}</p>
            <p>Trạng thái nội bộ: <strong>{order.status}</strong> · NCC gần nhất: <strong>{order.lastProviderStatus ?? "Chưa đọc"}</strong></p>
            <p className="text-muted-foreground">Đã thu {money(order.chargedVnd)} đ · Hoàn {money(order.refundedVnd)} đ</p>
            {order.lastProviderPollAt && <p className="text-xs text-muted-foreground">Quan sát lúc: {new Date(order.lastProviderPollAt).toLocaleString("vi-VN")}</p>}
            {order.pollPausedForReview && <p className="font-medium text-amber-700">Tạm ngừng tự kiểm tra: cần đối soát thủ công</p>}
            {!order.pollPausedForReview && order.nextProviderPollAt && <p className="text-xs text-muted-foreground">Lịch đọc tiếp theo: {new Date(order.nextProviderPollAt).toLocaleString("vi-VN")}</p>}
            {(order.pollFailureCount ?? 0) > 0 && <p className="text-xs text-muted-foreground">Số lần truy vấn lỗi gần nhất: {order.pollFailureCount}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setSelectedOrderId(order.id)} className="rounded border px-3 py-2">Xem lịch sử</button>
            <button type="button" disabled={!allowed || poll.isPending || livePoll.isPending} onClick={() => liveAllowed ? livePoll.mutate({ orderId: order.id }) : poll.mutate({ orderId: order.id })} className="rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50">Đọc trạng thái NCC</button>
          </div>
        </div>
      </article>)}
    </section>
    {selectedOrderId && <section className="space-y-2 rounded-xl border p-4 text-sm">
      <h2 className="font-medium">Lịch sử quan sát đơn #{selectedOrderId.slice(-8)}</h2>
      {!observations.data?.length && <p className="text-muted-foreground">Chưa có bằng chứng trạng thái cho đơn này.</p>}
      {observations.data?.map(o => <div key={o.id} className="rounded border p-3">
        <p><strong>{o.upstreamStatus}</strong> · {o.decision === "REVIEW" ? "Cần kiểm tra thủ công" : o.decision === "MATCHED" ? "Khớp trạng thái" : "Tiếp tục theo dõi"}</p>
        <p>Nội bộ lúc đọc: {o.internalStatusAtObservation} · Start: {o.startCount ?? "—"} · Remains: {o.remains ?? "—"}</p>
        {o.decision === "REVIEW" && ["COMPLETED", "PARTIAL", "CANCELED", "FAILED"].includes(o.upstreamStatus) &&
          <button type="button" className="underline" onClick={() => { setTerminalOrderId(selectedOrderId); setTerminalObservationId(o.id) }}>Chọn bằng chứng này để quyết toán terminal</button>}
        <p className="text-xs text-muted-foreground">{new Date(o.lastSeenAt).toLocaleString("vi-VN")}</p>
      </div>)}
    </section>}
  </main>
}

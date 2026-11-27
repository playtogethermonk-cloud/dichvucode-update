"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function AdminMarketFinance() {
  const trpc = useTRPC(), qc = useQueryClient(), [status,
    setStatus] = useState<"ALL" | "REQUESTED" | "PROCESSING" | "PAID" | "REJECTED">("REQUESTED"), [note, setNote] = useState(""),
    [reference, setReference] = useState(""), [msg, setMsg] = useState("")
  const { data: withdrawals } = useQuery(trpc.adminMarketplaceFinance.withdrawals.queryOptions({ status })),
    { data: settings } = useQuery(trpc.adminMarketplaceFinance.settings.queryOptions())
  const [claimOrder, setClaimOrder] = useState(""), [claimAmount, setClaimAmount] = useState(1000), [claimReason,
    setClaimReason] = useState(""), [cancelReason, setCancelReason] = useState("")
  const { data: claims } = useQuery(trpc.adminMarketplaceFinance.postSettlementClaims.queryOptions())
  const { data: flags } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const postRefund = useMutation(trpc.adminMarketplaceFinance.postSettlementRefund.mutationOptions({ onSuccess: async (res) => { setMsg(res.refunded ? "Đã thu hồi đủ và hoàn tiền vào ví Buyer." : `Đã mở hồ sơ, còn ${money(res.remaining)} cần thu hồi. Chưa ghi có ví Buyer.`); setClaimOrder(""); setClaimReason(""); await Promise.all([qc.invalidateQueries({ queryKey: trpc.adminMarketplaceFinance.postSettlementClaims.queryKey() }), qc.invalidateQueries({ queryKey: trpc.adminMarketplaceFinance.withdrawals.queryKey() })]) }, onError: e => setMsg(e.message) }))
  const cancelRecovery = useMutation(trpc.adminMarketplaceFinance.cancelPostSettlementRefund.mutationOptions({ onSuccess: async (res) => { setMsg(`Đã hủy hồ sơ. Trả ${money(res.returnedToSeller)} vào số dư Seller và xóa ${money(res.debtCleared)} công nợ.`); setCancelReason(""); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceFinance.postSettlementClaims.queryKey() }) }, onError: e => setMsg(e.message) }))
  const [fee, setFee] = useState<number | null>(null), [hours, setHours] = useState<number | null>(null), [minimum, setMinimum] = useState<number | null>(null), [dual, setDual] = useState<number | null>(null), [affShare, setAffShare] = useState<number | null>(null)
  const decide = useMutation(trpc.adminMarketplaceFinance.decideWithdrawal.mutationOptions({ onSuccess: async () => { setMsg("Đã ghi nhận quyết định."); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceFinance.withdrawals.queryKey() }) }, onError: e => setMsg(e.message) }))
  const [changeReason, setChangeReason] = useState("")
  const { data: settingsAudits } = useQuery(trpc.adminMarketplaceFinance.financeSettingsAudit.queryOptions())
  const save = useMutation(trpc.adminMarketplaceFinance.updateSettings.mutationOptions({ onSuccess: async () => { setMsg("Đã lưu cấu hình và nhật ký Admin; chỉ áp dụng cho đơn mua mới."); setChangeReason(""); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceFinance.settings.queryKey() }); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceFinance.financeSettingsAudit.queryKey() }) }, onError: e => setMsg(e.message) }))
  return <div className="mx-auto max-w-6xl space-y-6 p-3 sm:p-6">
    <h1 className="text-2xl font-bold">Tài chính Marketplace · Admin</h1>
    <p className="text-sm text-muted-foreground">TẤT CẢ yêu cầu rút tiền đều phải được Admin duyệt thủ công. Admin tự chuyển tiền tại ngân hàng, đối chiếu kết quả rồi mới xác nhận Đã chuyển khoản; VNHost không tự duyệt hoặc tự chuyển khoản.</p>
    {settings && <form onSubmit={e => { e.preventDefault(); save.mutate({ commissionBps: fee ?? settings.commissionBps, reviewHours: hours ?? settings.reviewHours, minWithdrawal: minimum ?? settings.minWithdrawal, dualApprovalThreshold: dual ?? settings.dualApprovalThreshold, affiliateFeeShareBps: affShare ?? settings.affiliateFeeShareBps, reason: changeReason.trim() }) }} className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
      <label className="text-sm">Phí sàn (điểm cơ bản, 500 = 5%)<input className="mt-1 w-full rounded-lg border bg-background p-2" type="number" min={0} max={3000} value={fee ?? settings.commissionBps} onChange={e => setFee(Number(e.target.value))} />
      </label>
      <label className="text-sm">Giữ tiền sau giao hàng (giờ; mặc định 168 = 7 ngày)<input className="mt-1 w-full rounded-lg border bg-background p-2" type="number" min={24} max={720} value={hours ?? settings.reviewHours} onChange={e => setHours(Number(e.target.value))} />
      </label>
      <label className="text-sm">Rút tối thiểu (đ)<input className="mt-1 w-full rounded-lg border bg-background p-2" type="number" min={1000} value={minimum ?? settings.minWithdrawal} onChange={e => setMinimum(Number(e.target.value))} />
      </label>
      <label className="text-sm">Ngưỡng rút tiền cần 2 Admin kiểm tra (đ)<input className="mt-1 w-full rounded-lg border bg-background p-2" type="number" min={1000000} max={1000000000} value={dual ?? settings.dualApprovalThreshold} onChange={e => setDual(Number(e.target.value))} />
      </label>
      <label className="text-sm">Tỷ lệ chia phí sàn cho Affiliate Marketplace (2000 = 20% phí sàn)<input className="mt-1 w-full rounded-lg border bg-background p-2" type="number" min={0} max={3000} value={affShare ?? settings.affiliateFeeShareBps} onChange={e => setAffShare(Number(e.target.value))} />
      </label>
      <p className="text-xs text-muted-foreground">Chỉ trả hoa hồng khi quyết toán xong đơn Seller; tính từ phí sàn, không trừ lợi nhuận Seller. Chức năng mặc định tắt trong Admin Marketplace / Tính năng.</p>
      <p className="text-xs text-muted-foreground sm:col-span-2">Thời hạn mới chỉ áp dụng cho đơn phát sinh sau khi lưu. Các đơn đã mua giữ snapshot thời hạn đã ghi trên đơn. Không dùng cấu hình này để rút ngắn đơn đang tranh chấp.</p>
      <label className="text-sm sm:col-span-2">Lý do thay đổi chính sách (bắt buộc, ít nhất 12 ký tự)
        <textarea className="mt-1 w-full rounded-lg border bg-background p-2" rows={2} minLength={12} maxLength={1000} value={changeReason} onChange={e => setChangeReason(e.target.value)} required />
      </label>
      <button disabled={save.isPending || changeReason.trim().length < 12} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground sm:col-span-2">Lưu cấu hình và ghi nhật ký</button>
    </form>}
    <section className="rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Nhật ký đổi cấu hình tài chính (30 lần gần nhất)</h2>
      {!settingsAudits?.length ? <p className="mt-2 text-sm text-muted-foreground">Chưa có bản ghi thay đổi.</p> :
        <ul className="mt-2 space-y-2 text-xs">{settingsAudits.map((item, index) =>
          <li key={index} className="rounded-lg border p-2"><strong>{new Date(item.changedAt).toLocaleString("vi-VN")}</strong> · Admin {item.adminId}<p>{item.reason}</p><p>Giữ tiền: {item.before.reviewHours} → {item.after.reviewHours} giờ</p></li>)}</ul>}
    </section>
    <div className="flex flex-wrap gap-2">{(["REQUESTED", "PROCESSING", "PAID", "REJECTED", "ALL"] as const).map(s => <button key={s} onClick={() => setStatus(s)} className={`rounded-lg border px-3 py-2 text-sm ${status === s ? "bg-primary text-primary-foreground" : ""}`}>{s}</button>)}</div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Ghi chú quyết định<input className="mt-1 w-full rounded-lg border bg-background p-2" value={note} onChange={e => setNote(e.target.value)} maxLength={1000} />
      </label>
      <label className="text-sm">Mã giao dịch ngân hàng (khi xác nhận đã chuyển)<input className="mt-1 w-full rounded-lg border bg-background p-2" value={reference} onChange={e => setReference(e.target.value)} maxLength={160} />
      </label>
    </div>
    {msg && <p role="status" className="text-sm">{msg}</p>}
    <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-bold">Hoàn tiền sau quyết toán — Admin đối soát</h2>
      <p className="text-sm text-muted-foreground">Chỉ Admin mở hồ sơ cho đơn Seller đã quyết toán và chưa từng hoàn tiền. Hệ thống giữ phần Seller từ số dư khả dụng và doanh thu tương lai, nhưng KHÔNG hoàn tiền Buyer cho tới khi đã thu hồi đủ. Phần phí sàn tương ứng do VNHost chịu. Không can thiệp rút tiền ngân hàng tự động.</p>
      {!flags?.postSettlementRecovery && <p className="text-sm text-amber-700">Chức năng đang tắt. Sau khi nghiệm thu, bật trong Admin Marketplace → Tính năng mở rộng.</p>}
      <form onSubmit={e => {
        e.preventDefault()
        if (window.confirm("Mở yêu cầu thu hồi tiền sau quyết toán? Khoản tiền Seller khả dụng có thể bị giữ ngay và hoàn cho Buyer nếu đã thu hồi đủ."))
          postRefund.mutate({ orderId: claimOrder, amount: claimAmount, reason: claimReason })
      }} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Mã đơn Seller đã hoàn tất<input required pattern="[0-9a-fA-F]{24}" maxLength={24} className="mt-1 w-full rounded-lg border bg-background p-2" value={claimOrder} onChange={e => setClaimOrder(e.target.value)} placeholder="ObjectId của đơn" />
        </label>
        <label className="text-sm">Số tiền hoàn (VND, tối đa 5 triệu)<input type="number" required min={1000} max={5000000} step={1} className="mt-1 w-full rounded-lg border bg-background p-2" value={claimAmount} onChange={e => setClaimAmount(Number(e.target.value))} />
        </label>
        <label className="text-sm sm:col-span-2">Lý do kèm chứng cứ đối soát<textarea required minLength={12} maxLength={1000} rows={3} className="mt-1 w-full rounded-lg border bg-background p-2" value={claimReason} onChange={e => setClaimReason(e.target.value)} />
        </label>
        <button disabled={postRefund.isPending || !flags?.postSettlementRecovery || claimOrder.length !== 24 || claimReason.trim().length < 12} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50 sm:col-span-2">Mở hồ sơ thu hồi và đối soát</button>
      </form>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Hồ sơ hoàn tiền sau quyết toán</h3>{!claims?.length ? <p className="text-sm text-muted-foreground">Chưa có hồ sơ.</p> : claims.map(c => <div key={c.id} className="rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <strong>{money(c.refundAmount)} · {c.status === "REFUNDED" ? "Đã hoàn ví Buyer" : c.status === "CANCELLED" ? "Hồ sơ đã hủy" : "Đang thu hồi phần Seller"}</strong>
            <span className="text-xs">{new Date(c.createdAt).toLocaleString("vi-VN")}</span>
          </div>
          <p className="mt-1 break-all text-xs">Đơn {c.orderId} · Seller {c.sellerId}</p>
          <p className="mt-1 text-xs">Phần Seller đã thu: {money(c.collectedSeller)} / {money(c.sellerShare)}; còn thiếu {money(c.remaining)}. Admin duyệt: {c.approvedBy}</p>
          <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{c.reason}</p>{c.status === "CANCELLED" && <p className="text-xs">Đã hủy: {c.cancelledReason}</p>}{c.status === "PENDING_RECOVERY" && <div className="mt-2 space-y-2">
            <input className="w-full rounded border bg-background p-2 text-xs" value={cancelReason} maxLength={1000} onChange={e => setCancelReason(e.target.value)} placeholder="Lý do hủy hồ sơ (ít nhất 12 ký tự)" />
            <button type="button" disabled={cancelRecovery.isPending || cancelReason.trim().length < 12} className="rounded border px-3 py-2 text-xs text-destructive" onClick={() => {
              if (window.confirm("Hủy hồ sơ đang thu hồi? Tiền đã thu sẽ được trả về số dư Seller."))
                cancelRecovery.mutate({ claimId: c.id, reason: cancelReason })
            }}>Hủy hồ sơ và trả tiền đã giữ</button>
          </div>}</div>)}</div>
    </section>
    <div className="space-y-3">{withdrawals?.map(w => <article key={w.id} className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{money(w.amount)} — {w.status}</strong>
        <span className="text-xs">{new Date(w.createdAt).toLocaleString("vi-VN")}</span>
      </div>
      <p className="mt-2 break-all text-sm">{w.bankName} / {w.accountNumber} / {w.accountHolder}</p>
      <p className="text-xs text-muted-foreground">Shop: {w.storeId} · Seller: {w.sellerId}</p>{w.processedBy && <p className="mt-1 text-xs text-muted-foreground">Admin bắt đầu xử lý: {w.processedBy}</p>}{settings && w.amount >= settings.dualApprovalThreshold && <p className="mt-1 text-xs font-medium text-amber-700">Khoản rút lớn: Admin xác minh chuyển khoản phải khác Admin bắt đầu xử lý.</p>}{w.bankReference && <p className="text-xs">Đã ghi nhận mã ngân hàng: {w.bankReference}</p>}
      <div className="mt-3 flex flex-wrap gap-2">{w.status === "REQUESTED" && <>
        <button disabled={decide.isPending} onClick={() => decide.mutate({ id: w.id, action: "PROCESS", note })} className="rounded-lg border px-3 py-2 text-sm">Bắt đầu xử lý</button>
        <button disabled={decide.isPending || note.trim().length < 10} onClick={() => {
          if (confirm("Từ chối và trả tiền về số dư Seller?"))
            decide.mutate({ id: w.id, action: "REJECT", note })
        }} className="rounded-lg border border-red-500 px-3 py-2 text-sm text-red-700">Từ chối</button></>}{w.status === "PROCESSING" && <button disabled={decide.isPending || reference.trim().length < 6 || note.trim().length < 10} onClick={() => {
          if (confirm("Tôi là Admin và đã tự chuyển đúng số tiền tới tài khoản người nhận ở ngân hàng, có mã đối soát. Xác nhận?"))
            decide.mutate({ id: w.id, action: "PAID", note, reference })
        }} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">Xác nhận đã chuyển khoản</button>}</div>
    </article>)}</div>
  </div>
}

"use client"
import { useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function SellerFinancePage() {
  const trpc = useTRPC(), qc = useQueryClient(), { data, error, isLoading } = useQuery(trpc.marketplaceFinance.sellerOverview.queryOptions())
  const { data: recoveryCases } = useQuery(trpc.marketplaceFinance.myRecoveryClaims.queryOptions())
  const [amount, setAmount] = useState(50000), [bankName, setBankName] = useState(""), [accountNumber, setAccountNumber] = useState(""),
    [accountHolder, setAccountHolder] = useState(""), [notice, setNotice] = useState("")
  const request = useMutation(trpc.marketplaceFinance.requestWithdrawal.mutationOptions({
    onSuccess: async () => { setNotice("Đã tạo yêu cầu rút tiền. Tiền được giữ đến khi Admin xác nhận chuyển khoản."); setAccountNumber(""); await qc.invalidateQueries({ queryKey: trpc.marketplaceFinance.sellerOverview.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  return <div className="mx-auto max-w-5xl space-y-6">
    <MarketHeading title="Tài chính gian hàng" subtitle="Doanh thu chờ kiểm tra không phải số dư có thể rút. Mọi yêu cầu rút tiền phải được Admin xét duyệt và chuyển khoản thủ công; không có duyệt/chuyển tiền tự động. API nhập hàng chỉ dành cho Admin." />
    <p className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">Chính sách bảo vệ 7 ngày: doanh thu chỉ trở thành số dư khả dụng sau khi đơn giao đủ, hết thời hạn giữ tiền và không còn tranh chấp. Buyer xác nhận nhận hàng không giải ngân sớm. Admin có thể đổi thời hạn cho đơn mới theo quy trình kiểm soát.</p>
    {error && <p role="alert" className="rounded-xl border border-red-300 p-3 text-red-600">{error.message}</p>}
    {isLoading ? <p>Đang tải số dư...</p> : data && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{
        label: "Khả dụng",
        amount: data.available
      }, { label: "Đang giữ để rút", amount: data.withdrawalHeld }, {
        label: "Chờ quyết toán",
        amount: data.awaitingSettlement
      }, { label: "Đang tranh chấp", amount: data.disputed }, { label: "Đã rút", amount: data.totalPaidOut },
      { label: "Công nợ hoàn tiền sau quyết toán", amount: data.recoveryDebt }, {
        label: "Phí sàn đã thu",
        amount: data.settledFees
      }].map(x => <div key={x.label} className="min-w-0 rounded-xl border bg-card p-4">
        <p className="text-xs text-muted-foreground">{x.label}</p>
        <p className="mt-2 break-all text-xl font-bold">{money(x.amount)}</p>
      </div>)}</div>
      {data.recoveryDebt > 0 && <p role="status" className="rounded-lg border p-3 text-sm text-amber-700">Gian hàng đang có {money(data.recoveryDebt)} phải thu hồi để hoàn tiền cho Buyer theo hồ sơ Admin. Doanh thu từ các đơn mới sẽ được bù trừ trước khi có thể rút.</p>}
      <form className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2 sm:p-6" onSubmit={e => {
        e.preventDefault()
        setNotice("")
        request.mutate({
          amount,
          bankName, accountNumber, accountHolder
        })
      }}>
        <h2 className="text-lg font-bold sm:col-span-2">Yêu cầu rút doanh thu</h2>
        <label className="text-sm">Số tiền rút (đ)<input type="number" min="1000" step="1000" className="mt-1 w-full rounded-lg border bg-background p-3" value={amount} onChange={e => setAmount(Number(e.target.value))} required />
        </label>
        <label className="text-sm">Ngân hàng<input maxLength={100} className="mt-1 w-full rounded-lg border bg-background p-3" value={bankName} onChange={e => setBankName(e.target.value)} required />
        </label>
        <label className="text-sm">Số tài khoản<input inputMode="numeric" autoComplete="off" minLength={6} maxLength={25} className="mt-1 w-full rounded-lg border bg-background p-3" value={accountNumber} onChange={e => setAccountNumber(e.target.value)} required />
        </label>
        <label className="text-sm">Chủ tài khoản<input maxLength={150} className="mt-1 w-full rounded-lg border bg-background p-3" value={accountHolder} onChange={e => setAccountHolder(e.target.value)} required />
        </label>
        <p className="text-xs text-muted-foreground sm:col-span-2">Admin sẽ chuyển khoản thủ công. Bạn chỉ được rút số dư khả dụng; không sử dụng khoản đang tranh chấp.</p>
        {notice && <p role="status" className="text-sm sm:col-span-2">{notice}</p>}<button disabled={request.isPending || amount > data.available || amount < 1000} className="rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50 sm:col-span-2">{request.isPending ? "Đang gửi..." : "Gửi yêu cầu rút tiền"}</button>
      </form>
      <section className="rounded-2xl border bg-card p-4 sm:p-6">
        <h2 className="mb-3 text-lg font-bold">Hồ sơ hoàn tiền sau quyết toán</h2>
        <p className="mb-2 text-xs text-muted-foreground">Admin ghi nhận lý do đối soát. Khoản công nợ được bù từ doanh thu Seller chưa rút; Buyer chỉ nhận hoàn tiền khi đã thu hồi đủ.</p>{!recoveryCases?.length ? <p className="text-sm text-muted-foreground">Chưa có hồ sơ.</p> : <div className="space-y-2">{recoveryCases.map(c => <div key={c.id} className="rounded-lg border p-3 text-sm">
          <p className="break-all text-xs">Đơn {c.orderId} · {c.status}</p>
          <p>Đã bù {money(c.collectedSeller)} / {money(c.sellerShare)}</p>
          <p className="whitespace-pre-wrap text-xs text-muted-foreground">{c.reason}</p>{c.cancelledReason && <p className="text-xs">Lý do hủy: {c.cancelledReason}</p>}</div>)}</div>}</section>
      <section className="rounded-2xl border bg-card p-4 sm:p-6">
        <h2 className="mb-3 text-lg font-bold">Lịch sử rút tiền</h2>
        <div className="space-y-2">{data.withdrawals.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có yêu cầu.</p> : data.withdrawals.map(w => <div key={w.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm">
          <div>
            <strong>{money(w.amount)}</strong>
            <p className="text-xs text-muted-foreground">{w.bankName} · ****{w.accountLast4} · {new Date(w.createdAt).toLocaleString("vi-VN")}</p>
          </div>
          <span>{w.status}</span>{w.adminNote && <p className="w-full text-xs text-muted-foreground">{w.adminNote}</p>}</div>)}</div>
      </section></>}
  </div>
}

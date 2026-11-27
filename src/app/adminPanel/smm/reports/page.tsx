"use client"
import Link from "next/link"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
const money = (v: number) => new Intl.NumberFormat("vi-VN").format(v) + " ₫"
export default function SmmFinancialReportPage() {
  const trpc = useTRPC()
  const [days, setDays] = useState<7 | 30 | 90>(30)
  const [dataScope, setDataScope] = useState<"qa" | "production">("production")
  const report = useQuery(trpc.adminSmm.financeReport.queryOptions({ days, dataScope }, { retry: false }))
  const data = report.data
  return <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
    <Link href="/adminPanel/smm" className="text-sm underline">← Quản trị SMM</Link>
    <h1 className="text-2xl font-semibold">Báo cáo doanh thu SMM – chưa đối soát NCC</h1>
    <p className="rounded-lg border border-amber-500 p-3 text-sm">Chỉ đọc. Không phải báo cáo kế toán hoặc lợi nhuận đã xác nhận. Không tự thay đổi đơn, số dư hay giá NCC.</p>
    <div className="flex flex-wrap gap-4">
      <label className="text-sm">Thời gian
        <select className="ml-2 rounded border bg-background p-2" value={days} onChange={e => setDays(Number(e.target.value) as 7 | 30 | 90)}>
          <option value={7}>7 ngày</option><option value={30}>30 ngày</option><option value={90}>90 ngày</option>
        </select>
      </label>
      <label className="text-sm">Phân vùng dữ liệu
        <select className="ml-2 rounded border bg-background p-2" value={dataScope} onChange={e => setDataScope(e.target.value as "qa" | "production")}>
          <option value="production">Dữ liệu production (không bao gồm QA)</option>
          <option value="qa">Dữ liệu QA sandbox</option>
        </select>
      </label>
    </div>
    {report.isLoading && <p role="status">Đang tổng hợp báo cáo…</p>}
    {report.error && <p role="alert" className="rounded border p-3 text-destructive">{report.error.message}</p>}
    {data && <>
      <p className="rounded border p-3 text-sm">{data.explanation}</p>
      {data.truncated && <p role="alert" className="rounded border border-amber-500 p-3 text-sm">Dữ liệu vượt 2.000 đơn; số liệu dưới đây chỉ tính 2.000 đơn gần nhất. Không dùng để quyết toán.</p>}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {([
          ["Số đơn được thống kê", data.totals.orders.toLocaleString("vi-VN")],
          ["Tiền đã ghi nợ", money(data.totals.chargedVnd)],
          ["Tiền đã hoàn", money(data.totals.refundedVnd)],
          ["Tiền thực thu trên đơn", money(data.totals.netCollectedVnd)],
          ["Tiền đang giữ (ước tính)", money(data.totals.outstandingHeldVnd)],
          ["Giá vốn ước tính trên đơn Completed", money(data.totals.estimatedCostCompletedVnd)],
          ["Biên ước tính của Completed", money(data.totals.estimatedMarginCompletedVnd)],
          ["Đơn có thể lệch sổ/đang cần rà", String(data.totals.journalMismatchOrders + data.totals.unknownUpstreamOrders)],
        ] as const).map(([label, value]) => <article key={label} className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">{label}</p><strong className="mt-2 block break-words text-lg">{value}</strong></article>)}
      </section>
      <section className="rounded-xl border p-4"><h2 className="mb-2 font-semibold">Trạng thái đơn</h2><div className="flex flex-wrap gap-3 text-sm">
        {Object.entries(data.statuses).map(([status, value]) => <span key={status} className="rounded border px-3 py-1">{status}: {value}</span>)}
      </div></section>
      <section className="overflow-x-auto rounded-xl border p-4"><h2 className="mb-3 font-semibold">Theo nhà cung cấp (không hiển thị khóa/API)</h2>
        <table className="min-w-full text-left text-sm"><thead><tr><th className="p-2">NCC</th><th className="p-2">Đơn</th><th className="p-2">Ghi nợ</th><th className="p-2">Hoàn</th><th className="p-2">Thực thu</th><th className="p-2">Giá vốn Completed ước tính</th><th className="p-2">Biên Completed ước tính</th><th className="p-2">Thiếu giá vốn</th></tr></thead>
          <tbody>{data.providers.map(p => <tr key={p.providerId} className="border-t"><td className="p-2">{p.providerName}</td><td className="p-2">{p.orders}</td><td className="p-2">{money(p.chargedVnd)}</td><td className="p-2">{money(p.refundedVnd)}</td><td className="p-2">{money(p.netCollectedVnd)}</td><td className="p-2">{money(p.estimatedCostCompletedVnd)}</td><td className="p-2">{money(p.estimatedMarginCompletedVnd)}</td><td className="p-2">{p.unknownCostOrders}</td></tr>)}</tbody></table>
      </section>
    </>}
  </main>
}

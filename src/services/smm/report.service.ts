/** Admin-only, read-only financial dashboard. Never changes orders or wallet. */
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { SmmProvider } from "@/models/smm-provider.model"
import { buildSmmReport, type SmmReportJournal, type SmmReportOrder } from "@/lib/smm/report"

export function smmReportEnabled(raw: string | undefined): boolean { return raw === "true" }
export async function getSmmAdminReport(input: { days: 7 | 30 | 90; dataScope: "qa" | "production" }) {
  if (!smmReportEnabled(process.env.SMM_REPORTS_ENABLED)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Báo cáo SMM chưa được bật" })
  }
  await connectDB()
  const since = new Date(Date.now() - input.days * 86_400_000)
  const filter = { qaSandbox: input.dataScope === "qa", createdAt: { $gte: since } }
  // Cap reads; never present incomplete totals as complete accounting figures.
  const [docs, totalCount] = await Promise.all([
    SmmOrder.find(filter).select("providerId status quantity reservedVnd chargedVnd refundedVnd pricingSnapshot")
      .sort({ createdAt: -1 }).limit(2001).lean(),
    SmmOrder.countDocuments(filter),
  ])
  const truncated = totalCount > 2000
  const selected = docs.slice(0, 2000)
  const ids = selected.map(d => d._id)
  const providerIds = [...new Set(selected.map(d => String(d.providerId)))]
  const [journalRows, providerDocs] = await Promise.all([
    SmmWalletOperation.find({ orderId: { $in: ids } }).select("orderId kind status amountVnd").lean(),
    SmmProvider.find({ _id: { $in: providerIds } }).select("name").lean(),
  ])
  const names = new Map(providerDocs.map(p => [String(p._id), p.name]))
  const report = buildSmmReport(selected.map(d => ({
    id: String(d._id), providerId: String(d.providerId), status: d.status, quantity: d.quantity,
    reservedVnd: d.reservedVnd, chargedVnd: d.chargedVnd, refundedVnd: d.refundedVnd,
    pricingSnapshot: d.pricingSnapshot,
  } satisfies SmmReportOrder)), journalRows.map(j => ({
    orderId: String(j.orderId), kind: j.kind, status: j.status, amountVnd: j.amountVnd,
  } satisfies SmmReportJournal)))
  return {
    ...report, providers: report.providers.map(p => ({ ...p, providerName: names.get(p.providerId) ?? "NCC không còn tồn tại" })),
    dataScope: input.dataScope, days: input.days, totalCount, truncated,
    isAuditedProfit: false as const,
    explanation: "Doanh thu dựa trên trạng thái đơn và sổ ví. Giá vốn tính theo snapshot gốc khi hoàn tất; KHÔNG phải giá vốn NCC đã đối soát. Đơn Partial/Canceled/Processing chưa có giá vốn chính thức.",
  }
}

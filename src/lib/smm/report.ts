/** Read-only SMM reporting maths. Supplier expense remains indicative until reconciled. */
import { calculateSmmQuote } from "./core"

export const SMM_REPORT_STATES = ["DRAFT", "RESERVED", "SUBMITTING", "UNKNOWN_UPSTREAM", "PROCESSING", "PARTIAL", "COMPLETED", "CANCELED", "REJECTED"] as const
export type SmmReportState = typeof SMM_REPORT_STATES[number]
export interface SmmReportOrder {
  id: string
  providerId: string
  status: string
  quantity: number
  reservedVnd: number
  chargedVnd: number
  refundedVnd: number
  pricingSnapshot?: { ratePerThousand?: string; fxVndPerCurrency?: string } | null
}
export interface SmmReportJournal {
  orderId: string
  kind: "RESERVE" | "CAPTURE" | "RELEASE" | "REFUND"
  status: string
  amountVnd: number
}

function safeAmount(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Giá trị ví SMM không hợp lệ")
  return value
}
function safeAdd(a: number, b: number): number {
  const sum = a + b
  if (!Number.isSafeInteger(sum)) throw new Error("Tổng tiền báo cáo vượt phạm vi an toàn")
  return sum
}
function estimatedSupplierCost(order: SmmReportOrder): number | null {
  const snap = order.pricingSnapshot
  if (!snap?.ratePerThousand || !snap?.fxVndPerCurrency || order.status !== "COMPLETED") return null
  try {
    return calculateSmmQuote({ sourceRatePerThousand: snap.ratePerThousand,
      fxVndPerCurrency: snap.fxVndPerCurrency, quantity: order.quantity, markupBps: 0 })
  } catch { return null }
}

export function buildSmmReport(orders: SmmReportOrder[], journal: SmmReportJournal[]) {
  const byOrder = new Map<string, SmmReportJournal[]>()
  for (const entry of journal) {
    if (entry.status !== "APPLIED") continue
    safeAmount(entry.amountVnd)
    const items = byOrder.get(entry.orderId) ?? []
    items.push(entry)
    byOrder.set(entry.orderId, items)
  }
  const totals = {
    orders: 0, reservedVnd: 0, chargedVnd: 0, refundedVnd: 0,
    netCollectedVnd: 0, outstandingHeldVnd: 0, estimatedCostCompletedVnd: 0,
    estimatedMarginCompletedVnd: 0, estimatedCostOrders: 0, unknownCostOrders: 0,
    journalMismatchOrders: 0, unknownUpstreamOrders: 0,
  }
  const statuses: Record<string, number> = {}
  const providers = new Map<string, { providerId: string; orders: number; chargedVnd: number; refundedVnd: number; netCollectedVnd: number;
    estimatedCostCompletedVnd: number; estimatedMarginCompletedVnd: number; estimatedCostOrders: number; unknownCostOrders: number }>()
  for (const order of orders) {
    safeAmount(order.reservedVnd); safeAmount(order.chargedVnd); safeAmount(order.refundedVnd)
    let financialMismatch = order.refundedVnd > order.chargedVnd || order.chargedVnd > order.reservedVnd
    const net = Math.max(0, order.chargedVnd - order.refundedVnd)
    totals.orders++
    totals.reservedVnd = safeAdd(totals.reservedVnd, order.reservedVnd)
    totals.chargedVnd = safeAdd(totals.chargedVnd, order.chargedVnd)
    totals.refundedVnd = safeAdd(totals.refundedVnd, order.refundedVnd)
    totals.netCollectedVnd = safeAdd(totals.netCollectedVnd, net)
    if (order.status === "RESERVED" || order.status === "SUBMITTING" || order.status === "UNKNOWN_UPSTREAM") {
      totals.outstandingHeldVnd = safeAdd(totals.outstandingHeldVnd, Math.max(0, order.reservedVnd - order.chargedVnd))
    }
    if (order.status === "UNKNOWN_UPSTREAM") totals.unknownUpstreamOrders++
    statuses[order.status] = (statuses[order.status] ?? 0) + 1
    const cost = estimatedSupplierCost(order)
    if (cost !== null) {
      totals.estimatedCostOrders++
      totals.estimatedCostCompletedVnd = safeAdd(totals.estimatedCostCompletedVnd, cost)
      const margin = totals.estimatedMarginCompletedVnd + (net - cost)
      if (!Number.isSafeInteger(margin)) throw new Error("Biên lợi nhuận ước tính vượt phạm vi an toàn")
      totals.estimatedMarginCompletedVnd = margin
    } else totals.unknownCostOrders++
    const row = providers.get(order.providerId) ?? { providerId: order.providerId, orders: 0, chargedVnd: 0, refundedVnd: 0,
      netCollectedVnd: 0, estimatedCostCompletedVnd: 0, estimatedMarginCompletedVnd: 0, estimatedCostOrders: 0, unknownCostOrders: 0 }
    row.orders++
    row.chargedVnd = safeAdd(row.chargedVnd, order.chargedVnd)
    row.refundedVnd = safeAdd(row.refundedVnd, order.refundedVnd)
    row.netCollectedVnd = safeAdd(row.netCollectedVnd, net)
    if (cost === null) row.unknownCostOrders++
    else {
      row.estimatedCostOrders++
      row.estimatedCostCompletedVnd = safeAdd(row.estimatedCostCompletedVnd, cost)
      const margin = row.estimatedMarginCompletedVnd + (net - cost)
      if (!Number.isSafeInteger(margin)) throw new Error("Biên ước tính NCC vượt phạm vi an toàn")
      row.estimatedMarginCompletedVnd = margin
    }
    providers.set(order.providerId, row)
    const entries = byOrder.get(order.id) ?? []
    const amountOf = (kind: SmmReportJournal["kind"]) => entries.filter(e => e.kind === kind).reduce((s, e) => safeAdd(s, e.amountVnd), 0)
    if (amountOf("RESERVE") !== order.reservedVnd || amountOf("CAPTURE") !== order.chargedVnd || amountOf("REFUND") !== order.refundedVnd ||
      (order.status === "CANCELED" && !order.chargedVnd && amountOf("RELEASE") !== order.reservedVnd)) {
      financialMismatch = true
    }
    if (financialMismatch) totals.journalMismatchOrders++
  }
  return { totals, statuses, providers: [...providers.values()].sort((a,b) => b.netCollectedVnd - a.netCollectedVnd) }
}

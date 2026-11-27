import { createHash } from "node:crypto"
import { normalizeSmmTargetLink } from "./batch-plan"

/** Historical SMM order archive only: NEVER imports money, supplier secrets,
 * wallet operations, or inserts into the live SmmOrder collection. */
const statuses = ["PENDING", "PROCESSING", "COMPLETED", "PARTIAL", "CANCELED", "FAILED", "UNKNOWN"] as const
export type HistoricalStatus = typeof statuses[number]
export interface HistoricalOrder {
  legacyOrderId: string; userId: string; serviceExternalId: string;
  link: string; quantity: number; amountVnd: number; status: HistoricalStatus; placedAt: string
}
export interface LegacyOrderExport {
  format: "vnhost-smm-historical-orders-v1"
  sourceId: string
  sourceSha256: string
  orders: HistoricalOrder[]
}
export function historicalDigest(orders: HistoricalOrder[]) {
  return createHash("sha256").update(JSON.stringify(orders)).digest("hex")
}
export function parseHistoricalOrders(raw: unknown): LegacyOrderExport {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("EXPORT_INVALID")
  const obj = raw as Record<string, unknown>
  if (Object.keys(obj).some(key => !["format", "sourceId", "sourceSha256", "orders"].includes(key)) ||
      obj.format !== "vnhost-smm-historical-orders-v1" ||
      typeof obj.sourceId !== "string" || !/^[A-Za-z0-9_-]{3,48}$/.test(obj.sourceId) ||
      typeof obj.sourceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(obj.sourceSha256) ||
      !Array.isArray(obj.orders) || obj.orders.length < 1 || obj.orders.length > 10000) throw new Error("EXPORT_INVALID")
  const seen = new Set<string>()
  const orders = obj.orders.map((rawRow: unknown) => {
    if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) throw new Error("ROW_INVALID")
    const r = rawRow as Record<string, unknown>
    if (Object.keys(r).some(k => !["legacyOrderId", "userId", "serviceExternalId", "link", "quantity", "amountVnd", "status", "placedAt"].includes(k)) ||
        typeof r.legacyOrderId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(r.legacyOrderId) ||
        typeof r.userId !== "string" || !/^[a-f0-9]{24}$/i.test(r.userId) ||
        typeof r.serviceExternalId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(r.serviceExternalId) ||
        typeof r.link !== "string" ||
        !Number.isSafeInteger(r.quantity) || (r.quantity as number) < 1 || (r.quantity as number) > 1e9 ||
        !Number.isSafeInteger(r.amountVnd) || (r.amountVnd as number) < 0 || (r.amountVnd as number) > 1e12 ||
        !statuses.includes(r.status as HistoricalStatus) ||
        typeof r.placedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.placedAt) ||
        !Number.isFinite(Date.parse(r.placedAt)) || new Date(r.placedAt).toISOString() !== r.placedAt ||
        Date.parse(r.placedAt) > Date.now() + 86400000) throw new Error("ROW_INVALID")
    const key = r.legacyOrderId
    if (seen.has(key)) throw new Error("DUPLICATE_LEGACY_ORDER")
    seen.add(key)
    return { legacyOrderId: key, userId: r.userId.toLowerCase(), serviceExternalId: r.serviceExternalId,
      link: normalizeSmmTargetLink(r.link), quantity: r.quantity as number, amountVnd: r.amountVnd as number,
      status: r.status as HistoricalStatus, placedAt: r.placedAt } satisfies HistoricalOrder
  })
  if (historicalDigest(orders) !== obj.sourceSha256) throw new Error("SOURCE_SHA256_MISMATCH")
  return { format: "vnhost-smm-historical-orders-v1", sourceId: obj.sourceId, sourceSha256: obj.sourceSha256, orders }
}

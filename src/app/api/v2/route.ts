/**
 * P45.6 SMM reseller API: read actions + explicit opt-in scoped quote/add.
 * `add` atomically RESERVES the VNHOST wallet and queues a single provider outbox.
 * It NEVER sends HTTP to the supplier from the API request. Cancel/refill are
 * handled through separately reviewed aftercare, not as unsupervised API writes.
 */
import { NextRequest, NextResponse } from "next/server"
import { Types } from "mongoose"
import { authenticateSmmApiKey, trustedSmmClientIp } from "@/services/smm/api-key.service"
import { listSmmCatalog } from "@/services/smm/catalog.service"
import { isSmmV2FormContentType, classifySmmV2ReadOnlyError, externalSmmOrderStatus, safeSmmV2Balance } from "@/lib/smm/api-contract"
import { parseSmmV2Request, smmV2KeyCanWrite, smmV2WriteApiEnabled, smmV2MaxOrderVnd, smmV2MaxDailyVnd, classifySmmV2LiveError } from "@/lib/smm/api-v2-live"
import { reserveLiveSmmOrder } from "@/services/smm/live-checkout.service"
import { getSmmQuote } from "@/services/smm/catalog.service"
import { SmmOrder } from "@/models/smm-order.model"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const respond = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } })
async function boundedBody(request: NextRequest): Promise<URLSearchParams> {
  if (!isSmmV2FormContentType(request.headers.get("content-type"))) throw new Error("Chỉ nhận biểu mẫu POST hợp lệ")
  const reader = request.body?.getReader()
  if (!reader) throw new Error("Nội dung trống")
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 8192) { await reader.cancel(); throw new Error("Dữ liệu yêu cầu quá lớn") }
    chunks.push(value)
  }
  const buffer = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)))
  try { return new URLSearchParams(new TextDecoder("utf-8", { fatal: true }).decode(buffer)) }
  catch { throw new Error("Dữ liệu yêu cầu không phải UTF-8 hợp lệ") }
}
function statusBody(row: { status: string; chargedVnd: number }) {
  // The source model does not currently track upstream start_count/remains.
  // Never fabricate progress counters for downstream resellers.
  return { status: externalSmmOrderStatus(row.status), charge: String(row.chargedVnd),
    start_count: null, remains: null, currency: "VND" }
}
export async function POST(request: NextRequest) {
  try {
    const form = await boundedBody(request)
    // Strictly validate all parameter names and cardinalities BEFORE touching
    // MongoDB or charging the caller's minute rate limit.
    const command = parseSmmV2Request(form)
    // Write enablement is a separate operator choice; read-only API keys do
    // not inherit purchase rights just because checkout is enabled globally.
    if (command.action === "add" && !smmV2WriteApiEnabled({
      mode: process.env.SMM_MODE, nodeEnv: process.env.NODE_ENV,
      flag: process.env.SMM_V2_WRITE_API_ENABLED, checkout: process.env.SMM_CHECKOUT_ENABLED,
      send: process.env.SMM_LIVE_SEND_ENABLED,
    })) throw new Error("API đặt đơn SMMv2 chưa được kích hoạt")
    const { userId, user, scopes } = await authenticateSmmApiKey(command.key, trustedSmmClientIp(request.headers))
    if (command.action === "services") {
      const catalog = await listSmmCatalog(String(userId))
      return respond(catalog.map(s => ({ service: s.id, name: s.name, type: s.type, rate: String(s.priceVndPer1000), min: String(s.min), max: String(s.max),
        refill: s.canRefill, cancel: s.canCancel, currency: "VND" })))
    }
    if (command.action === "balance") return respond({ balance: safeSmmV2Balance(user.money, user.reservedMoney), currency: "VND" })
    if (command.action === "quote") {
      const quote = await getSmmQuote(command.serviceId, command.quantity, String(userId))
      return respond({ service: quote.serviceId, quantity: quote.quantity,
        expected_total_vnd: quote.totalVnd, currency: "VND", indicative: true })
    }
    if (command.action === "add") {
      if (!smmV2KeyCanWrite(scopes)) throw new Error("Khóa API không có quyền đặt đơn")
      if (command.expectedTotalVnd > smmV2MaxOrderVnd(process.env.SMM_V2_MAX_ORDER_VND)) {
        throw new Error("Số tiền đặt qua API vượt hạn mức")
      }
      // This is NOT evidence of supplier acceptance. A separate authenticated
      // worker sends the durable outbox exactly once after the wallet reserve.
      const order = await reserveLiveSmmOrder({
        userId: String(userId), serviceId: command.serviceId, quantity: command.quantity,
        targetLink: command.targetLink, expectedTotalVnd: command.expectedTotalVnd,
        clientIdempotencyKey: command.clientIdempotencyKey,
        apiDailyLimitVnd: smmV2MaxDailyVnd(process.env.SMM_V2_MAX_DAILY_VND),
      })
      return respond({ order: order.orderId, status: externalSmmOrderStatus(order.status),
        reserved_vnd: order.reservedVnd, charged_vnd: order.chargedVnd,
        currency: "VND", queued: order.status === "RESERVED", idempotent: order.idempotent }, 202)
    }
    if (command.action !== "status") throw new Error("Action không được hỗ trợ hoặc chưa được mở")
    const ids = command.orderIds
    const rows = await SmmOrder.find({ userId, _id: { $in: ids.map(id => new Types.ObjectId(id)) }, qaSandbox: false }).select("_id status chargedVnd").lean()
    const indexed = new Map(rows.map(row => [String(row._id).toLowerCase(), statusBody(row)]))
    if (!command.multiple) return respond(indexed.get(ids[0].toLowerCase()) ?? { error: "Mã đơn không tồn tại" })
    return respond(Object.fromEntries(ids.map(id => [id, indexed.get(id.toLowerCase()) ?? { error: "Mã đơn không tồn tại" }])))
  } catch (error) {
    // Do not expose secrets, DB internals or upstream responses to unknown clients.
    const failure = classifySmmV2LiveError(error) ?? classifySmmV2ReadOnlyError(error)
    return respond({ error: failure.message }, failure.status)
  }
}
export async function GET() { return respond({ error: "SMMv2 chỉ chấp nhận POST" }, 405) }

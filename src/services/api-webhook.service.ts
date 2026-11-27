import { createHmac, randomUUID } from "node:crypto"
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import https from "node:https"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { ApiWebhook, ApiWebhookDelivery, ApiWebhookEventOutbox, API_WEBHOOK_EVENTS } from "@/models/api-webhook.model"
import { encryptValue, decryptValue } from "@/lib/encryption"
function isPrivateIpv4(address: string): boolean {
  const p = address.split(".").map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return true
  const [a, b, c] = p
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    (a === 192 && b === 88 && c === 99)
}
function isPrivateIpv6(address: string): boolean {
  const a = address.toLowerCase().split("%", 1)[0]
if (a === "::" || a === "::1" || a.startsWith("fc") || a.startsWith("fd") || a.startsWith("fe8") || a.startsWith("fe9") || a.startsWith("fea") || a.startsWith("feb") || a.startsWith("ff"))
    return true
  const mapped = a.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped)
    return isPrivateIpv4(mapped[1])
  return false
}
function assertPublicAddress(address: string) {
  const family = isIP(address)
  if (!family || (family === 4 ? isPrivateIpv4(address) : isPrivateIpv6(address))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Webhook URL không được trỏ tới IP private, loopback hoặc reserved" })
  }
}
async function resolvePublicAddresses(hostname: string): Promise<Array<{
  address: string
  family: number
}>> {
  const family = isIP(hostname)
  if (family) {
    assertPublicAddress(hostname)
    return [{ address: hostname, family }]
  }
  let records: Array<{
    address: string
    family: number
  }>
  try {
    records = await lookup(hostname, { all: true, verbatim: true })
  }
  catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể phân giải DNS của webhook URL" })
  }
  if (!records.length)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Webhook hostname không có DNS record" })
  for (const record of records)
    assertPublicAddress(record.address)
  return records
}
export async function validateWebhookUrl(raw: string): Promise<string> {
  let url: URL
  try {
    url = new URL(raw.trim())
  }
  catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Webhook URL không hợp lệ" })
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Webhook chỉ chấp nhận HTTPS trên cổng 443, không có userinfo" })
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (!hostname || hostname === "localhost" || /\.(local|internal|lan|home|test|invalid)$/.test(hostname)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Hostname webhook không được phép" })
  }
  await resolvePublicAddresses(hostname)
  url.hash = ""
  return url.toString()
}
function validateEventList(events: string[]): string[] {
  const allowed = new Set<string>(API_WEBHOOK_EVENTS)
  const unique = [...new Set(events.map((event) => event.trim()).filter(Boolean))]
  if (!unique.length || unique.length > API_WEBHOOK_EVENTS.length || unique.some((event) => !allowed.has(event) && event !== "*")) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Danh sách webhook events không hợp lệ" })
  }
  return unique
}
export async function createApiWebhook(input: {
  userId: Types.ObjectId | string
  url: string
  events: string[]
}) {
  const count = await ApiWebhook.countDocuments({ userId: input.userId, status: "active" })
  if (count >= 20)
    throw new TRPCError({ code: "FORBIDDEN", message: "Mỗi tài khoản chỉ được có tối đa 20 webhook đang hoạt động" })
  const url = await validateWebhookUrl(input.url)
  const events = validateEventList(input.events)
  const secret = `whsec_${randomUUID().replace(/-/g, "")}${randomUUID().replace(/-/g, "")}`
  const secretEnc = encryptValue(secret)
  if (!secretEnc)
    throw new Error("Không thể mã hóa webhook secret")
  const doc = await ApiWebhook.create({ userId: input.userId, url, events, secretEnc, status: "active" })
  return { id: String(doc._id), url: doc.url, events: doc.events, secret }
}
export async function listApiWebhooks(userId: Types.ObjectId | string) {
  const docs = await ApiWebhook.find({ userId }).select("url events status lastDeliveredAt createdAt updatedAt").sort({ createdAt: -1 }).lean() as any[]
return docs.map((doc) => ({ id: String(doc._id), url: doc.url, events: doc.events, status: doc.status, lastDeliveredAt: doc.lastDeliveredAt, createdAt: doc.createdAt, updatedAt: doc.updatedAt }))
}
export async function revokeApiWebhook(userId: Types.ObjectId | string, id: string) {
  const result = await ApiWebhook.updateOne({ _id: id, userId, status: { $ne: "revoked" } }, { $set: { status: "revoked" } })
  if (!result.matchedCount)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy webhook" })
}
export async function updateApiWebhook(userId: Types.ObjectId | string, id: string, patch: {
  url?: string
  events?: string[]
  status?: "active" | "disabled"
}) {
  const update: Record<string, unknown> = {}
  if (patch.url !== undefined)
    update.url = await validateWebhookUrl(patch.url)
  if (patch.events !== undefined)
    update.events = validateEventList(patch.events)
  if (patch.status !== undefined)
    update.status = patch.status
  const doc = await ApiWebhook.findOneAndUpdate({ _id: id, userId, status: { $ne: "revoked" } }, { $set: update }, { new: true }).select("url events status")
  if (!doc)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy webhook" })
  return { id: String(doc._id), url: doc.url, events: doc.events, status: doc.status }
}
export async function dispatchApiWebhookEvent(input: {
  userId: Types.ObjectId | string
  eventId: string
  eventType: string
  data: Record<string, unknown>
}) {
  if (!API_WEBHOOK_EVENTS.includes(input.eventType as any)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Webhook event type không được hỗ trợ" })
  }
  // First persist the domain event. The scheduled dispatcher fans it out to subscriptions;
  // a provider worker/API process restart cannot silently lose the event after this write.
await ApiWebhookEventOutbox.updateOne({ userId: input.userId, eventId: input.eventId }, { $setOnInsert: { userId: input.userId, eventId: input.eventId, eventType: input.eventType, data: input.data, status: "pending", attempts: 0, maxAttempts: 8, nextAttemptAt: new Date(), leaseUntil: null } }, { upsert: true })
  return { eventId: input.eventId, queued: true }
}
async function dispatchOutboxEvent(eventId: string) {
  const now = new Date()
const event = await ApiWebhookEventOutbox.findOneAndUpdate({ _id: eventId, status: { $in: ["pending", "processing"] }, nextAttemptAt: { $lte: now }, $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] }, { $set: { status: "processing", leaseUntil: new Date(now.getTime() + 30000) }, $inc: { attempts: 1 } }, { new: true })
  if (!event)
    return { claimed: false }
  try {
const subscriptions = await ApiWebhook.find({ userId: event.userId, status: "active", $or: [{ events: event.eventType }, { events: "*" }] }).select("_id").lean() as any[]
    if (subscriptions.length) {
      const payload = { id: event.eventId, type: event.eventType, createdAt: event.createdAt.toISOString(), data: event.data }
      const operations = subscriptions.map((subscription) => ({
        updateOne: {
          filter: { webhookId: subscription._id, eventId: event.eventId },
update: { $setOnInsert: { userId: event.userId, webhookId: subscription._id, eventId: event.eventId, eventType: event.eventType, payload, status: "pending" as const, attempts: 0, maxAttempts: 8, nextAttemptAt: new Date(), leaseUntil: null } },
          upsert: true,
        },
      }))
      await ApiWebhookDelivery.bulkWrite(operations, { ordered: false })
    }
await ApiWebhookEventOutbox.updateOne({ _id: event._id, status: "processing" }, { $set: { status: "dispatched", dispatchedAt: new Date(), leaseUntil: null, lastError: null } })
    return { claimed: true, dispatched: true, deliveriesQueued: subscriptions.length }
  }
  catch (error) {
    const finished = event.attempts >= event.maxAttempts
    const delayMs = Math.min(60 * 60000, 30000 * (2 ** Math.max(0, event.attempts - 1)))
    await ApiWebhookEventOutbox.updateOne({ _id: event._id }, {
      $set: {
        status: finished ? "failed" : "pending", leaseUntil: null,
        lastError: (error instanceof Error ? error.message : "Webhook outbox dispatch failed").slice(0, 1000),
        nextAttemptAt: new Date(Date.now() + delayMs),
      }
    })
    return { claimed: true, dispatched: false }
  }
}
function retryAfterMs(value: string | null): number | null {
  if (!value)
    return null
  const seconds = Number(value)
  if (Number.isFinite(seconds))
    return Math.max(1000, Math.min(60 * 60000, seconds * 1000))
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(1000, Math.min(60 * 60000, date - Date.now())) : null
}
async function sendWebhook(urlValue: string, secret: string, deliveryId: string, eventType: string, payload: Record<string, unknown>) {
  const url = new URL(await validateWebhookUrl(urlValue))
  const hostname = url.hostname.replace(/^\[|\]$/g, "")
  // Resolve and pin the public IP used by this request, preventing DNS rebinding between validation and connect.
  const addresses = await resolvePublicAddresses(hostname)
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const body = JSON.stringify(payload)
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`, "utf8").digest("hex")
  const headers = {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
    "user-agent": "VNHost-Webhooks/1.0",
    "x-vnhost-event": eventType,
    "x-vnhost-delivery": deliveryId,
    "x-vnhost-timestamp": timestamp,
    "x-vnhost-signature": `t=${timestamp},v1=${signature}`,
  }
  return new Promise<{
    ok: boolean
    status: number
    text: string
    retryMs: number | null
  }>((resolve, reject) => {
    const pinnedLookup = ((_: string, options: any, callback: (...args: any[]) => void) => {
      if (options?.all)
        return callback(null, addresses)
      const wantedFamily = typeof options === "number" ? options : options?.family
      const chosen = addresses.find((entry) => !wantedFamily || entry.family === wantedFamily) || addresses[0]
      callback(null, chosen.address, chosen.family)
    }) as any
    const request = https.request({
      protocol: "https:", hostname, port: 443,
      path: `${url.pathname}${url.search}`,
      method: "POST", servername: hostname, lookup: pinnedLookup,
      headers, timeout: 10000,
    }, (response) => {
      let text = ""
      let received = 0
      response.setEncoding("utf8")
      response.on("data", (chunk: string) => {
        received += Buffer.byteLength(chunk)
        if (received <= 8192)
          text += chunk
        else
          request.destroy(new Error("Webhook response exceeded 8KB"))
      })
      response.on("end", () => {
        const status = response.statusCode || 0
resolve({ ok: status >= 200 && status < 300, status, text: text.slice(0, 1000), retryMs: retryAfterMs(response.headers["retry-after"] ? String(response.headers["retry-after"]) : null) })
      })
    })
    request.on("timeout", () => request.destroy(new Error("Webhook request timed out")))
    request.on("error", reject)
    request.end(body)
  })
}
export async function deliverApiWebhookDelivery(deliveryId: string) {
  const now = new Date()
const delivery = await ApiWebhookDelivery.findOneAndUpdate({ _id: deliveryId, status: { $in: ["pending", "retry", "processing"] }, nextAttemptAt: { $lte: now }, $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] }, { $set: { status: "processing", leaseUntil: new Date(now.getTime() + 30000) }, $inc: { attempts: 1 } }, { new: true })
  if (!delivery)
    return { claimed: false }
  const webhook = await ApiWebhook.findOne({ _id: delivery.webhookId, userId: delivery.userId, status: "active" }).select("url +secretEnc")
  if (!webhook) {
await ApiWebhookDelivery.updateOne({ _id: delivery._id }, { $set: { status: "failed", leaseUntil: null, lastError: "Webhook subscription không còn hoạt động" } })
    return { claimed: true, delivered: false }
  }
  const secret = decryptValue((webhook as any).secretEnc)
  if (!secret) {
    await ApiWebhookDelivery.updateOne({ _id: delivery._id }, { $set: { status: "failed", leaseUntil: null, lastError: "Không thể giải mã webhook secret" } })
    return { claimed: true, delivered: false }
  }
  try {
    const result = await sendWebhook(webhook.url, secret, String(delivery._id), delivery.eventType, delivery.payload)
    if (result.ok) {
await ApiWebhookDelivery.updateOne({ _id: delivery._id }, { $set: { status: "delivered", leaseUntil: null, lastHttpStatus: result.status, responseSnippet: result.text, lastError: null, deliveredAt: new Date() } })
      await ApiWebhook.updateOne({ _id: webhook._id }, { $set: { lastDeliveredAt: new Date() } })
      return { claimed: true, delivered: true, status: result.status }
    }
    const finished = delivery.attempts >= delivery.maxAttempts
    const delayMs = result.retryMs ?? Math.min(60 * 60000, 30000 * (2 ** Math.max(0, delivery.attempts - 1)))
    await ApiWebhookDelivery.updateOne({ _id: delivery._id }, {
      $set: {
        status: finished ? "failed" : "retry", leaseUntil: null, lastHttpStatus: result.status,
        responseSnippet: result.text, lastError: `Webhook returned HTTP ${result.status}`,
        nextAttemptAt: new Date(Date.now() + delayMs),
      }
    })
    return { claimed: true, delivered: false, status: result.status }
  }
  catch (error) {
    const finished = delivery.attempts >= delivery.maxAttempts
    const delayMs = Math.min(60 * 60000, 30000 * (2 ** Math.max(0, delivery.attempts - 1)))
    await ApiWebhookDelivery.updateOne({ _id: delivery._id }, {
      $set: {
        status: finished ? "failed" : "retry", leaseUntil: null,
        lastError: (error instanceof Error ? error.message : "Webhook delivery failed").slice(0, 1000),
        nextAttemptAt: new Date(Date.now() + delayMs),
      }
    })
    return { claimed: true, delivered: false, error: true }
  }
}
export async function runApiWebhookDeliveryBatch(limit = 50) {
  const boundedLimit = Math.max(1, Math.min(100, limit))
  const now = new Date()
  const outboxDocs = await ApiWebhookEventOutbox.find({
    $or: [
      { status: "pending", nextAttemptAt: { $lte: now } },
      { status: "processing", leaseUntil: { $lt: now } },
    ],
  }).select("_id").sort({ nextAttemptAt: 1 }).limit(boundedLimit).lean() as any[]
  const outboxResults = []
  for (const doc of outboxDocs)
    outboxResults.push(await dispatchOutboxEvent(String(doc._id)))
  const docs = await ApiWebhookDelivery.find({
    $or: [
      { status: { $in: ["pending", "retry"] }, nextAttemptAt: { $lte: now } },
      { status: "processing", leaseUntil: { $lt: now } },
    ],
  }).select("_id").sort({ nextAttemptAt: 1 }).limit(boundedLimit).lean() as any[]
  const results = []
  for (const doc of docs)
    results.push(await deliverApiWebhookDelivery(String(doc._id)))
  return { outboxScanned: outboxDocs.length, outboxResults, scanned: docs.length, results }
}
export async function testApiWebhook(userId: Types.ObjectId | string, webhookId: string) {
  const webhook = await ApiWebhook.findOne({ _id: webhookId, userId, status: "active" }).select("_id")
  if (!webhook)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy webhook đang hoạt động" })
  const eventId = `evt_test_${randomUUID()}`
const payload = { id: eventId, type: "webhook.test", createdAt: new Date().toISOString(), data: { message: "VNHost webhook test", sentAt: new Date().toISOString() } }
const delivery = await ApiWebhookDelivery.create({ userId, webhookId: webhook._id, eventId, eventType: "webhook.test", payload, status: "pending" as const, attempts: 0, maxAttempts: 8, nextAttemptAt: new Date() })
  await deliverApiWebhookDelivery(String(delivery._id))
  return { eventId, deliveryId: String(delivery._id), message: "Đã gửi yêu cầu kiểm thử; xem delivery log để biết kết quả" }
}
export async function retryApiWebhookDelivery(userId: Types.ObjectId | string, webhookId: string, deliveryId: string) {
const result = await ApiWebhookDelivery.updateOne({ _id: deliveryId, webhookId, userId, status: { $in: ["failed", "retry"] } }, { $set: { status: "pending", attempts: 0, nextAttemptAt: new Date(), leaseUntil: null, lastError: null } })
  if (!result.matchedCount)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy delivery thất bại hoặc có thể retry" })
  return { deliveryId, queued: true }
}
export async function listApiWebhookDeliveries(userId: Types.ObjectId | string, webhookId: string, limit = 50) {
  const owned = await ApiWebhook.exists({ _id: webhookId, userId })
  if (!owned)
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy webhook" })
const items = await ApiWebhookDelivery.find({ webhookId, userId }).select("eventId eventType status attempts maxAttempts lastHttpStatus lastError responseSnippet deliveredAt createdAt updatedAt").sort({ createdAt: -1 }).limit(Math.max(1, Math.min(100, limit))).lean() as any[]
return items.map((item) => ({ id: String(item._id), eventId: item.eventId, eventType: item.eventType, status: item.status, attempts: item.attempts, maxAttempts: item.maxAttempts, httpStatus: item.lastHttpStatus, lastError: item.lastError, response: item.responseSnippet, deliveredAt: item.deliveredAt, createdAt: item.createdAt, updatedAt: item.updatedAt }))
}

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { Types } from "mongoose"
import { authorizedSmmAdminRest } from "@/lib/smm/admin-rest"
import { assertSmmAdminPermission } from "@/services/smm/admin-rbac.service"
import { adminSuspendChildPanel } from "@/services/smm/child-panel.service"
import { adminSetSmmVisibility } from "@/services/smm/catalog.service"
import { insertLog } from "@/services/log.service"
import { connectDB } from "@/lib/db"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmProvider } from "@/models/smm-provider.model"
import { SmmService } from "@/models/smm-service.model"
import { SmmTenant } from "@/models/smm-tenant.model"
import { SmmHistoricalOrder } from "@/models/smm-historical-order.model"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } })
function actor() { return process.env.SMM_ADMIN_REST_ACTOR_ID! }
function authorized(req: NextRequest, method: "GET" | "POST") {
  return authorizedSmmAdminRest(req.headers, method)
}
/** A12 admin REST v1 read endpoints, cursor pagination via ObjectId.
 * Never return provider secrets, raw wallet balances or user credentials. */
export async function GET(req: NextRequest) {
  if (!authorized(req, "GET")) return reply({ error: "UNAUTHORIZED" }, 401)
  try {
    const resource = req.nextUrl.searchParams.get("resource")
    if (!resource || !["orders", "providers", "services", "tenants", "historical_orders"].includes(resource) ||
        [...req.nextUrl.searchParams.keys()].some(k => !["resource", "limit", "before"].includes(k))) return reply({ error: "BAD_QUERY" }, 400)
    const limit = Number(req.nextUrl.searchParams.get("limit") ?? "30")
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) return reply({ error: "BAD_LIMIT" }, 400)
    const before = req.nextUrl.searchParams.get("before")
    if (before && !/^[a-f\d]{24}$/i.test(before)) return reply({ error: "BAD_CURSOR" }, 400)
    await assertSmmAdminPermission(actor(), (resource === "providers" || resource === "services") ? "catalog.read"
      : resource === "tenants" ? "tenant.review" : "orders.read")
    await connectDB()
    const range = before ? { _id: { $lt: new Types.ObjectId(before) } } : {}
    if (resource === "orders") {
      const rows = await SmmOrder.find({ ...range, qaSandbox: false }).select("_id userId providerId serviceId tenantId quantity status reservedVnd chargedVnd refundedVnd createdAt")
        .sort({ _id: -1 }).limit(limit).lean()
      return reply({ resource, rows: rows.map(r => ({ id: String(r._id), userId: String(r.userId), tenantId: r.tenantId ? String(r.tenantId) : null,
        providerId: String(r.providerId), serviceId: String(r.serviceId), quantity: r.quantity, status: r.status,
        reservedVnd: r.reservedVnd, chargedVnd: r.chargedVnd, refundedVnd: r.refundedVnd })),
      nextCursor: rows.length === limit ? String(rows.at(-1)!._id) : null })
    }
    if (resource === "providers") {
      const rows = await SmmProvider.find(range).select("_id name enabled currency fxVndPerCurrency lastSyncedAt")
        .sort({ _id: -1 }).limit(limit).lean()
      return reply({ resource, rows: rows.map(r => ({ id: String(r._id), name: r.name, enabled: r.enabled,
        currency: r.currency, lastSyncedAt: r.lastSyncedAt })),
      nextCursor: rows.length === limit ? String(rows.at(-1)!._id) : null })
    }
    if (resource === "services") {
      const rows = await SmmService.find(range).select("_id providerId externalId name type min max available visible canCancel canRefill")
        .sort({ _id: -1 }).limit(limit).lean()
      return reply({ resource, rows: rows.map(r => ({ id: String(r._id), providerId: String(r.providerId),
        externalId: r.externalId, name: r.name, type: r.type, min: r.min, max: r.max,
        available: r.available, visible: r.visible, canCancel: r.canCancel, canRefill: r.canRefill })),
      nextCursor: rows.length === limit ? String(rows.at(-1)!._id) : null })
    }
    if (resource === "tenants") {
      const rows = await SmmTenant.find(range).select("_id ownerId slug domain state tlsStatus")
        .sort({ _id: -1 }).limit(limit).lean()
      return reply({ resource, rows: rows.map(r => ({ id: String(r._id), ownerId: String(r.ownerId),
        slug: r.slug, domain: r.domain, state: r.state, tlsStatus: r.tlsStatus ?? null })),
      nextCursor: rows.length === limit ? String(rows.at(-1)!._id) : null })
    }
    const rows = await SmmHistoricalOrder.find(range).select("_id sourceId legacyOrderId userId status amountVnd placedAt")
      .sort({ _id: -1 }).limit(limit).lean()
    return reply({ resource, rows: rows.map(r => ({ id: String(r._id), sourceId: r.sourceId,
      legacyOrderId: r.legacyOrderId, userId: String(r.userId), status: r.status,
      amountVnd: r.amountVnd, placedAt: r.placedAt })),
    nextCursor: rows.length === limit ? String(rows.at(-1)!._id) : null })
  } catch { return reply({ error: "ADMIN_READ_FAILED" }, 503) }
}
const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("suspend_tenant"), tenantId: z.string().regex(/^[a-f\d]{24}$/i),
    reason: z.string().trim().min(10).max(300) }).strict(),
  z.object({ action: z.literal("set_service_visibility"), serviceId: z.string().regex(/^[a-f\d]{24}$/i),
    visible: z.boolean(), reason: z.string().trim().min(10).max(300) }).strict(),
])
export async function POST(req: NextRequest) {
  if (!authorized(req, "POST")) return reply({ error: "UNAUTHORIZED" }, 401)
  try {
    if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return reply({ error: "BAD_TYPE" }, 415)
    const raw = await req.text()
    if (Buffer.byteLength(raw, "utf8") > 2048) return reply({ error: "TOO_LARGE" }, 413)
    const command = commandSchema.safeParse(JSON.parse(raw))
    if (!command.success) return reply({ error: "BAD_BODY" }, 400)
    if (command.data.action === "set_service_visibility") {
      await assertSmmAdminPermission(actor(), "catalog.write")
      const result = await adminSetSmmVisibility(command.data.serviceId, command.data.visible)
      await insertLog({ userId: new Types.ObjectId(actor()),
        action: `Admin REST SMM service visibility ${result.id}=${result.visible}: ${command.data.reason}` })
      return reply(result)
    }
    await assertSmmAdminPermission(actor(), "tenant.review")
    const result = await adminSuspendChildPanel(actor(), command.data.tenantId)
    await insertLog({ userId: new Types.ObjectId(actor()), action: `Admin REST SMM suspended tenant ${command.data.tenantId}: ${command.data.reason}` })
    return reply({ suspended: result.suspended, tenantId: command.data.tenantId })
  } catch { return reply({ error: "ADMIN_WRITE_FAILED" }, 503) }
}

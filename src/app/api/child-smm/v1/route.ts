import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { authenticateTenantCheckout, executeTenantCheckout } from "@/services/smm/tenant-checkout.service"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const id = z.string().regex(/^[a-f0-9]{24}$/i)
const reqId = z.string().regex(/^[A-Za-z0-9_-]{10,100}$/)
const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("balance") }).strict(),
  z.object({ action: z.literal("quote"), serviceId: id, quantity: z.number().int().positive().max(1e9) }).strict(),
  z.object({ action: z.literal("status"), requestId: reqId }).strict(),
  z.object({ action: z.literal("add"), serviceId: id, quantity: z.number().int().positive().max(1e9),
    targetLink: z.string().min(1).max(2048), expectedTotalVnd: z.number().int().positive().max(1e12),
    requestId: reqId, clientRef: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/) }).strict(),
])
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } })
export async function POST(req: NextRequest) {
  try {
    if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return reply({ error: "BAD_CONTENT_TYPE" }, 415)
    const length = Number(req.headers.get("content-length") ?? 0)
    if (length > 4096) return reply({ error: "PAYLOAD_TOO_LARGE" }, 413)
    const text = await req.text()
    if (Buffer.byteLength(text, "utf8") > 4096) return reply({ error: "PAYLOAD_TOO_LARGE" }, 413)
    const command = commandSchema.safeParse(JSON.parse(text))
    if (!command.success) return reply({ error: "BAD_REQUEST" }, 400)
    const { tenant, owner, keyId } = await authenticateTenantCheckout(req)
    const data = await executeTenantCheckout(tenant, owner, keyId, command.data)
    return reply(data, command.data.action === "add" ? 202 : 200)
  } catch (err) {
    // No DB internals, provider credentials or user details in public errors.
    const error = err instanceof Error ? err.message : "UNKNOWN"
    return reply({ error: ["RATE_LIMIT", "TENANT_LIMIT", "TENANT_DISABLED", "TENANT_INACTIVE", "OWNER_INACTIVE", "IP_DENIED", "INVALID_HOST", "UNAUTHORIZED"].includes(error)
      ? error : "ORDER_FAILED" }, error === "RATE_LIMIT" ? 429 : error === "TENANT_LIMIT" ? 409 : 403)
  }
}
export async function GET() { return reply({ error: "POST_ONLY" }, 405) }

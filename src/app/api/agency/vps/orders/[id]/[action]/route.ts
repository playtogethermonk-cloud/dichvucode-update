import type { NextRequest } from "next/server"
import { createHash } from "node:crypto"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { runCustomerServiceAction } from "@/services/customer-service-actions.service"
import { executeIdempotentServiceOperation, validateIdempotencyKey } from "@/services/api-operation.service"
import { dispatchApiWebhookEvent } from "@/services/api-webhook.service"
import { logger } from "@/lib/logger"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const renewSchema = z.object({ billingCycle: z.string().trim().min(1).max(64), coupon: z.string().trim().min(1).max(64).optional() }).strict()
const cancelSchema = z.object({ confirm: z.literal(true) }).strict()

export const POST = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const parts = new URL(req.url).pathname.split("/").filter(Boolean)
  const id = decodeURIComponent(parts.at(-2) || "")
  const action = parts.at(-1) ?? ""
  if (!id || !["renew", "cancel"].includes(action || "")) throw new TRPCError({ code: "NOT_FOUND", message: "Endpoint VPS action không tồn tại" })
  const idempotencyKey = validateIdempotencyKey(req.headers.get("idempotency-key"))
  let raw: unknown
  try { raw = await req.json() } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Body phải là JSON hợp lệ" }) }
  const parsed = (action === "renew" ? renewSchema : cancelSchema).safeParse(raw)
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: parsed.error.issues[0]?.message || "Payload không hợp lệ" })

  const result = await executeIdempotentServiceOperation({
    credentialId: ctx.credentialId, userId: ctx.userId, idempotencyKey,
    resourceType: "vps", resourceId: id, action: action as "renew" | "cancel", request: parsed.data,
    execute: async () => {
      const actionData = action === "renew" ? { billingcycle: (parsed.data as z.infer<typeof renewSchema>).billingCycle, coupon: (parsed.data as z.infer<typeof renewSchema>).coupon } : {}
      const output = await runCustomerServiceAction(String(ctx.userId), "vps", id, action, actionData, false) as Record<string, unknown>
      // Never expose output.detail/order.info: those objects may contain root credentials.
      const safeResult: Record<string, unknown> = { success: output.success === true, message: String(output.message || "") }
      for (const key of ["amount", "cycle", "expiresAt", "status", "alreadyCancelled"]) if (output[key] !== undefined) safeResult[key] = output[key]
      return safeResult
    },
  })
  if (!result.result.alreadyCancelled) {
    const eventId = `op_${createHash("sha256").update(`${ctx.credentialId}:${idempotencyKey}:vps:${action}`).digest("hex")}`
    await dispatchApiWebhookEvent({ userId: ctx.userId, eventId, eventType: `vps.${action === "renew" ? "renewed" : "cancelled"}`, data: { orderId: id, ...result.result } })
  }
  return apiSuccess({ ...result.result, operationId: result.operationId, idempotent: result.idempotent }, { requestId: ctx.requestId })
}, { scope: "vps:write" })

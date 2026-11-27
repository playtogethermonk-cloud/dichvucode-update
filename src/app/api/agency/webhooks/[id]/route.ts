import type { NextRequest } from "next/server"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { revokeApiWebhook, updateApiWebhook } from "@/services/api-webhook.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const patchSchema = z.object({ url: z.string().url().max(2048).optional(), events: z.array(z.string()).min(1).max(20).optional(), status: z.enum(["active", "disabled"]).optional() }).strict()

export const PATCH = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const id = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).at(-1) || "")
  let raw: unknown
  try { raw = await req.json() } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Body phải là JSON hợp lệ" }) }
  const parsed = patchSchema.safeParse(raw)
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: parsed.error.issues[0]?.message || "Payload không hợp lệ" })
  return apiSuccess(await updateApiWebhook(ctx.userId, id, parsed.data), { requestId: ctx.requestId })
}, { scope: "webhooks:write" })

export const DELETE = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const id = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).at(-1) || "")
  await revokeApiWebhook(ctx.userId, id)
  return apiSuccess({ id, revoked: true }, { requestId: ctx.requestId })
}, { scope: "webhooks:write" })

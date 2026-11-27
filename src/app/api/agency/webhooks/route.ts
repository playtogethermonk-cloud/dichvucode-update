import type { NextRequest } from "next/server"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { createApiWebhook, listApiWebhooks } from "@/services/api-webhook.service"
import { API_WEBHOOK_EVENTS } from "@/models/api-webhook.model"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const createSchema = z.object({ url: z.string().url().max(2048), events: z.array(z.string()).min(1).max(20) }).strict()

export const GET = withApiAuth(async (_req: NextRequest, ctx) => {
  await connectDB()
  return apiSuccess({ items: await listApiWebhooks(ctx.userId), availableEvents: [...API_WEBHOOK_EVENTS] }, { requestId: ctx.requestId })
}, { scope: "webhooks:read" })

export const POST = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  let raw: unknown
  try { raw = await req.json() } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Body phải là JSON hợp lệ" }) }
  const parsed = createSchema.safeParse(raw)
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: parsed.error.issues[0]?.message || "Webhook payload không hợp lệ" })
  const created = await createApiWebhook({ userId: ctx.userId, ...parsed.data })
  return apiSuccess(created, { status: 201, message: "Tạo webhook thành công. Hãy lưu secret ngay vì chỉ hiển thị một lần.", requestId: ctx.requestId })
}, { scope: "webhooks:write" })

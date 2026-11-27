import type { NextRequest } from "next/server"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { listApiWebhookDeliveries } from "@/services/api-webhook.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const id = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).at(-2) || "")
  const limitRaw = new URL(req.url).searchParams.get("limit")
  const limit = limitRaw === null ? 50 : Number(limitRaw)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new TRPCError({ code: "BAD_REQUEST", message: "limit phải nằm trong khoảng 1–100" })
  return apiSuccess({ items: await listApiWebhookDeliveries(ctx.userId, id, limit) }, { requestId: ctx.requestId })
}, { scope: "webhooks:read" })

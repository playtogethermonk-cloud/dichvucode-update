import type { NextRequest } from "next/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { testApiWebhook } from "@/services/api-webhook.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const id = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).at(-2) || "")
  const result = await testApiWebhook(ctx.userId, id)
  return apiSuccess(result, { status: 202, requestId: ctx.requestId })
}, { scope: "webhooks:write" })

import type { NextRequest } from "next/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { retryApiWebhookDelivery } from "@/services/api-webhook.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const parts = new URL(req.url).pathname.split("/").filter(Boolean)
  const webhookId = decodeURIComponent(parts[parts.length - 4] || "")
  const deliveryId = decodeURIComponent(parts[parts.length - 2] || "")
  const result = await retryApiWebhookDelivery(ctx.userId, webhookId, deliveryId)
  return apiSuccess(result, { status: 202, requestId: ctx.requestId })
}, { scope: "webhooks:write" })

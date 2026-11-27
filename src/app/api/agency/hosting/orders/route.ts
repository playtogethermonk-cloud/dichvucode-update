/**
 * GET /api/agency/hosting/orders — đơn Hosting của API credential owner.
 * POST /api/agency/hosting/orders — tạo đơn Hosting (Idempotency-Key bắt buộc).
 */
import type { NextRequest } from "next/server"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { HostingOrder } from "@/models/service-order.model"
import { assertHostingCommerceEnabled } from "@/lib/service-commerce-flags"
import { createHostingOrder } from "@/services/hosting-order.service"
import { dispatchApiWebhookEvent } from "@/services/api-webhook.service"
import { logger } from "@/lib/logger"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const createSchema = z.object({
  packageId: z.string().trim().min(1).max(128),
  domain: z.string().trim().min(1).max(253),
  months: z.number().int().min(1).max(120),
  coupon: z.string().trim().min(1).max(64).optional(),
  username: z.string().trim().min(3).max(16).regex(/^[a-z0-9]+$/).optional(),
  password: z.string().min(8).max(128).optional(),
}).strict()

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["active", "expired", "suspended", "pending", "failed", "deleted", "cancelled"]).optional(),
})

function readIdempotencyKey(req: NextRequest): string {
  const key = (req.headers.get("idempotency-key") || "").trim()
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Thiếu hoặc sai header Idempotency-Key (8–128 ký tự: chữ, số, ., _, :, -)",
    })
  }
  return key
}

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const url = new URL(req.url)
  const parsed = querySchema.safeParse({
    page: url.searchParams.get("page") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
  })
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Tham số truy vấn không hợp lệ" })

  const { page, limit, status } = parsed.data
  const filter: Record<string, unknown> = { userId: ctx.userId, trash: 0 }
  if (status) filter.status = status
  const [orders, total] = await Promise.all([
    HostingOrder.find(filter)
      .select("packageId provider serverIp whmServerId username email domainName infoPackage price month total status paymentStatus provisioningState startDate endDate createdAt updatedAt")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    HostingOrder.countDocuments(filter),
  ])

  return apiSuccess({
    items: (orders as any[]).map((order) => ({
      id: String(order._id),
      packageId: order.packageId,
      packageName: order.infoPackage?.name ?? null,
      provider: order.provider,
      serverIp: order.serverIp,
      username: order.username,
      email: order.email,
      domain: order.domainName,
      amount: Number(order.total || 0),
      months: Number(order.month || 1),
      status: order.status,
      paymentStatus: order.paymentStatus,
      provisioningState: order.provisioningState,
      startDate: order.startDate,
      endDate: order.endDate,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  }, { requestId: ctx.requestId })
}, { scope: "hosting:read" })

export const POST = withApiAuth(async (req: NextRequest, ctx) => {
  assertHostingCommerceEnabled()
  const idempotencyKey = readIdempotencyKey(req)
  let raw: unknown
  try { raw = await req.json() } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Body phải là JSON hợp lệ" })
  }
  const parsed = createSchema.safeParse(raw)
  if (!parsed.success) {
    throw new TRPCError({ code: "BAD_REQUEST", message: parsed.error.issues[0]?.message ?? "Dữ liệu Hosting không hợp lệ" })
  }

  const result = await createHostingOrder(ctx.userId, {
    ...parsed.data,
    idempotencyKey,
  })
  await dispatchApiWebhookEvent({
    userId: ctx.userId,
    eventId: `hosting_order_created_${result.orderId}`,
    eventType: "hosting.order.created",
    data: { orderId: result.orderId, status: result.status, amount: result.amount, provisioning: result.provisioning },
  })
  return apiSuccess(result, {
    status: result.idempotent ? 200 : 201,
    message: result.idempotent ? "Đã nhận diện yêu cầu lặp; trả lại đơn hiện có" : result.message,
    requestId: ctx.requestId,
  })
}, { scope: "hosting:write" })

/**
 * GET /api/agency/vps/orders — đơn VPS của API credential owner.
 * POST /api/agency/vps/orders — tạo đơn VPS (Idempotency-Key bắt buộc).
 */
import type { NextRequest } from "next/server"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { VpsOrder, VPS_SITES } from "@/models/service-order.model"
import { LegacyVpsPlan } from "@/models/legacy-vps.model"
import { assertVpsCommerceEnabled } from "@/lib/service-commerce-flags"
import { createVpsOrder } from "@/services/vps-order.service"
import { dispatchApiWebhookEvent } from "@/services/api-webhook.service"
import { logger } from "@/lib/logger"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const createSchema = z.object({
  packageId: z.string().trim().min(1).max(128),
  site: z.enum(VPS_SITES).optional(),
  billingCycle: z.string().trim().min(1).max(64),
  os: z.string().trim().min(1).max(128),
  cpu: z.number().int().min(1).max(256),
  ram: z.number().int().min(1).max(1048576),
  disk: z.number().int().min(1).max(1048576),
  quantity: z.number().int().min(1).max(50).optional().default(1),
  coupon: z.string().trim().min(1).max(64).optional(),
}).strict()

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["active", "pending", "cancel", "cancelled", "expired", "suspended", "failed"]).optional(),
  site: z.enum(VPS_SITES).optional(),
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

async function findPlanForPackage(packageId: string) {
  const id = packageId.trim()
  const numericId = Number(id)
  const or: Record<string, unknown>[] = [
    { legacyId: id },
    { providerProductId: id },
    { slug: id },
    { "metadata.product_id": id },
  ]
  if (!Number.isNaN(numericId)) or.push({ "metadata.product_id": numericId }, { package_id: numericId })
  let plan: any = null
  if (/^[a-f0-9]{24}$/i.test(id)) {
    plan = await LegacyVpsPlan.findOne({ _id: id, visible: { $ne: false } }).lean()
  }
  if (!plan) plan = await LegacyVpsPlan.findOne({ visible: { $ne: false }, $or: or }).lean()
  return plan
}

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const url = new URL(req.url)
  const parsed = querySchema.safeParse({
    page: url.searchParams.get("page") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    site: url.searchParams.get("site") ?? undefined,
  })
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Tham số truy vấn không hợp lệ" })

  const { page, limit, status, site } = parsed.data
  const filter: Record<string, unknown> = { userId: ctx.userId }
  if (status) filter.status = status
  if (site) filter.site = site
  const [orders, total] = await Promise.all([
    VpsOrder.find(filter)
      .select("vpsId remoteId site billingCycle billingCycleDay info status price cost totalPrice totalCost paymentStatus provisioningState createdAt updatedAt")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    VpsOrder.countDocuments(filter),
  ])

  return apiSuccess({
    items: (orders as any[]).map((order) => {
      const info = order.info && typeof order.info === "object" ? order.info : {}
      return {
        id: String(order._id),
        packageId: order.vpsId,
        remoteId: order.remoteId,
        site: order.site,
        billingCycle: order.billingCycle,
        billingCycleDay: order.billingCycleDay,
        packageName: info.packageName || info.product_name || null,
        ip: info.ip || info.ip_address || null,
        os: info.osName || info.os || null,
        cpu: info.cpu ?? null,
        ram: info.ram ?? null,
        disk: info.disk ?? null,
        status: order.status,
        paymentStatus: order.paymentStatus,
        provisioningState: order.provisioningState,
        amount: Number(order.totalPrice || 0),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      }
    }),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  }, { requestId: ctx.requestId })
}, { scope: "vps:read" })

export const POST = withApiAuth(async (req: NextRequest, ctx) => {
  assertVpsCommerceEnabled()
  const idempotencyKey = readIdempotencyKey(req)
  let raw: unknown
  try { raw = await req.json() } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Body phải là JSON hợp lệ" })
  }
  const parsed = createSchema.safeParse(raw)
  if (!parsed.success) {
    throw new TRPCError({ code: "BAD_REQUEST", message: parsed.error.issues[0]?.message ?? "Dữ liệu VPS không hợp lệ" })
  }

  await connectDB()
  const plan = await findPlanForPackage(parsed.data.packageId)
  if (!plan) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy gói VPS khả dụng" })
  const site = String(plan.providerSite || plan.metadata?.site || "").toUpperCase()
  if (!VPS_SITES.includes(site as (typeof VPS_SITES)[number])) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gói VPS chưa được cấu hình nhà cung cấp hợp lệ" })
  }
  if (parsed.data.site && parsed.data.site !== site) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Nhà cung cấp không khớp với cấu hình của gói VPS" })
  }

  const result = await createVpsOrder(ctx.userId, {
    ...parsed.data,
    site: site as (typeof VPS_SITES)[number],
    idempotencyKey,
  })
  await dispatchApiWebhookEvent({
    userId: ctx.userId,
    eventId: `vps_order_created_${result.orderId}`,
    eventType: "vps.order.created",
    data: { orderId: result.orderId, status: result.status, amount: result.amount, site, provisioning: result.provisioning },
  })
  return apiSuccess(result, {
    status: result.idempotent ? 200 : 201,
    message: result.idempotent ? "Đã nhận diện yêu cầu lặp; trả lại đơn hiện có" : result.message,
    requestId: ctx.requestId,
  })
}, { scope: "vps:write" })

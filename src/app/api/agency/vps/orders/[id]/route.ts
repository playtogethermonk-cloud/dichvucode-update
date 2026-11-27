/** GET /api/agency/vps/orders/:id — chi tiết đơn VPS, không xuất secret/root password. */
import type { NextRequest } from "next/server"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { VpsOrder } from "@/models/service-order.model"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  const id = decodeURIComponent(req.nextUrl.pathname.split("/").pop() || "")
  if (!Types.ObjectId.isValid(id)) throw new TRPCError({ code: "BAD_REQUEST", message: "ID đơn hàng không hợp lệ" })
  const order = await VpsOrder.findOne({ _id: id, userId: ctx.userId })
    .select("vpsId remoteId site billingCycle billingCycleDay info status price cost totalPrice totalCost paymentStatus provisioningState createdAt updatedAt")
    .lean() as any
  if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn VPS" })

  const info = order.info && typeof order.info === "object" ? order.info : {}
  return apiSuccess({
    id: String(order._id),
    packageId: order.vpsId,
    remoteId: order.remoteId,
    site: order.site,
    billingCycle: order.billingCycle,
    billingCycleDay: order.billingCycleDay,
    packageName: info.packageName || info.product_name || null,
    providerProductId: info.providerProductId || null,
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
  }, { requestId: ctx.requestId })
}, { scope: "vps:read" })

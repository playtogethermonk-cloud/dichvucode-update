/** GET /api/agency/hosting/orders/:id — chi tiết đơn Hosting thuộc user hiện tại. */
import type { NextRequest } from "next/server"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { HostingOrder } from "@/models/service-order.model"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  const id = decodeURIComponent(req.nextUrl.pathname.split("/").pop() || "")
  if (!Types.ObjectId.isValid(id)) throw new TRPCError({ code: "BAD_REQUEST", message: "ID đơn hàng không hợp lệ" })

  const order = await HostingOrder.findOne({ _id: id, userId: ctx.userId, trash: 0 })
    .select("packageId provider serverIp whmServerId username email domainName infoPackage price month total status paymentStatus provisioningState startDate endDate createdAt updatedAt")
    .lean() as any
  if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn Hosting" })

  return apiSuccess({
    id: String(order._id),
    packageId: order.packageId,
    packageName: order.infoPackage?.name ?? null,
    provider: order.provider,
    serverIp: order.serverIp,
    whmServerId: order.whmServerId,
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
  }, { requestId: ctx.requestId })
}, { scope: "hosting:read" })

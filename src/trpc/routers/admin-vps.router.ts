import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { VpsActionJob } from "@/models/vps-action-job.model"
import { VpsOrder } from "@/models/service-order.model"
import { insertLog } from "@/services/log.service"
import {
  listAdminVps,
  getAdminVpsDetail,
  updateAdminVps,
  deleteAdminVps,
  performAdminVpsAction,
  syncAllAdminVps,
  createAdminVps,
} from "@/services/admin-vps.service"

export const adminVpsRouter = createTRPCRouter({
  /**
   * Danh sách đơn hàng VPS kèm bộ lọc và thống kê tài chính
   */
  list: adminProcedure
    .input(
      z
        .object({
          page: z.number().int().min(1).default(1),
          limit: z.number().int().min(1).max(1000).default(20),
          site: z.string().trim().max(32).optional(),
          search: z.string().trim().max(100).optional(),
          username: z.string().trim().max(100).optional(),
          ip: z.string().trim().max(100).optional(),
          status: z.string().trim().max(32).optional(),
          shortByDate: z.string().trim().max(10).optional(),
          dateFrom: z.string().trim().max(32).optional(),
          dateTo: z.string().trim().max(32).optional(),
          sortBy: z.string().trim().max(32).optional(),
          sortOrder: z.enum(["asc", "desc"]).optional(),
        })
        .strict()
    )
    .query(async ({ input }) => {
      await connectDB()
      return listAdminVps(input)
    }),

  /**
   * Chi tiết đơn hàng VPS cho Admin
   */
  getDetail: adminProcedure
    .input(
      z
        .object({
          id: z.string().trim().min(1),
        })
        .strict()
    )
    .query(async ({ input }) => {
      await connectDB()
      return getAdminVpsDetail(input.id)
    }),

  /**
   * Cập nhật thông tin đơn hàng VPS
   */
  update: adminProcedure
    .input(
      z
        .object({
          id: z.string().trim().min(1),
          vpsId: z.string().trim().optional(),
          remoteId: z.string().trim().optional(),
          site: z.enum(["VNCLOUD", "CLOUDNEST", "H2CLOUD"]).optional(),
          status: z.enum(["active", "pending", "cancel", "cancelled", "expired", "suspended", "deleted"]).optional(),
          ip: z.string().trim().optional(),
          username: z.string().trim().optional(),
          password: z.string().trim().optional(),
          os: z.string().trim().optional(),
          price: z.number().min(0).optional(),
          cost: z.number().min(0).optional(),
          totalPrice: z.number().min(0).optional(),
          totalCost: z.number().min(0).optional(),
          billingCycle: z.string().trim().optional(),
          billingCycleDay: z.number().int().min(1).optional(),
          nextDueDate: z.string().trim().optional(),
          textConfig: z.string().trim().optional(),
        })
        .strict()
    )
    .mutation(async ({ input, ctx }) => {
      await connectDB()
      const res = await updateAdminVps(input)
      insertLog({
        userId: ctx.user._id,
        action: `admin_vps_update: #${input.id}`,
        ip: ctx.ip,
      }).catch(() => {})
      return res
    }),

  /**
   * Thao tác điều khiển VPS (Start, Stop, Restart, Rebuild, Renew, Sync, Transfer)
   */
  action: adminProcedure
    .input(
      z
        .object({
          id: z.string().trim().min(1),
          action: z.string().trim().min(1),
          osId: z.string().trim().optional(),
          targetEmail: z.string().trim().optional(),
        })
        .strict()
    )
    .mutation(async ({ input, ctx }) => {
      await connectDB()
      const res = await performAdminVpsAction(input)
      insertLog({
        userId: ctx.user._id,
        action: `admin_vps_${input.action}: #${input.id}`,
        ip: ctx.ip,
      }).catch(() => {})
      return res
    }),

  /**
   * Các lệnh Start/Stop/Restart có kết quả chưa xác định. Admin phải kiểm tra
   * trạng thái thực tế trên portal provider trước khi giải phóng khóa thao tác.
   */
  unresolvedPowerActions: adminProcedure
    .input(z.object({ limit: z.number().int().min(1).max(100).default(30) }).strict())
    .query(async ({ input }) => {
      await connectDB()
      const jobs = await VpsActionJob.find({ status: "unknown" })
        .select("_id orderId userId provider remoteId action status message error providerStatus createdAt startedAt")
        .sort({ createdAt: -1 })
        .limit(input.limit)
        .lean()
      const orderIds = jobs.map((job: any) => job.orderId)
      const orders = orderIds.length
        ? await VpsOrder.find({ _id: { $in: orderIds } }).select("_id orderId ip packageName planName status site").lean()
        : []
      const byId = new Map<string, any>(orders.map((order: any) => [String(order._id), order] as const))
      return jobs.map((job: any) => {
        const order: any = byId.get(String(job.orderId))
        return {
          id: String(job._id),
          orderId: String(job.orderId),
          displayOrderId: order?.orderId || String(job.orderId).slice(-8),
          ip: order?.ip || null,
          packageName: order?.packageName || order?.planName || null,
          orderStatus: order?.status || null,
          provider: job.provider,
          remoteId: job.remoteId,
          action: job.action,
          message: job.message || null,
          error: job.error || null,
          providerStatus: job.providerStatus ?? null,
          createdAt: job.createdAt,
          startedAt: job.startedAt ?? null,
        }
      })
    }),

  /**
   * Đóng một job unknown sau khi admin đã xác minh kết quả trực tiếp trên provider.
   * Không có bất kỳ lệnh gọi provider tự động nào trong mutation này.
   */
  resolvePowerAction: adminProcedure
    .input(z.object({
      jobId: z.string().trim().min(1).max(128),
      outcome: z.enum(["applied", "not_applied"]),
      note: z.string().trim().min(5).max(500),
    }).strict())
    .mutation(async ({ input, ctx }) => {
      await connectDB()
      const job = await VpsActionJob.findOne({ _id: input.jobId, status: "unknown" })
      if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy job chưa xác định hoặc job đã được xử lý" })

      if (input.outcome === "applied") {
        const order = await VpsOrder.findById(job.orderId)
        if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn VPS liên quan; chưa thể xác nhận job" })
        const info: Record<string, any> = { ...(order.info as any || {}) }
        if (job.action === "on") {
          info["vps-status"] = "running"
          info["html-vps-status"] = '<span class="text-success">Đang hoạt động</span>'
        } else if (job.action === "off") {
          info["vps-status"] = "off"
          info["html-vps-status"] = '<span class="text-secondary">Đã tắt</span>'
        } else {
          info["vps-status"] = "restarting"
          info["html-vps-status"] = '<span class="text-warning">Đang khởi động lại</span>'
        }
        order.info = info
        order.markModified("info")
        await order.save()
      }

      const now = new Date()
      const update = await VpsActionJob.updateOne(
        { _id: job._id, status: "unknown" },
        {
          $set: {
            status: input.outcome === "applied" ? "completed" : "failed",
            message: input.outcome === "applied"
              ? `Admin xác nhận nhà cung cấp đã thực hiện lệnh. ${input.note}`
              : `Admin xác nhận nhà cung cấp chưa thực hiện lệnh. ${input.note}`,
            error: input.outcome === "applied" ? null : (job.error || input.note),
            finishedAt: now,
            expiresAt: new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000),
            workerId: null,
            leaseUntil: null,
          },
          $unset: { activeKey: 1 },
        }
      )
      if (!update.modifiedCount) throw new TRPCError({ code: "CONFLICT", message: "Job đã được xử lý bởi một yêu cầu khác" })

      insertLog({
        userId: ctx.user._id,
        action: `admin_vps_power_job_resolved: ${String(job._id)} => ${input.outcome}; ${input.note}`,
        ip: ctx.ip,
      }).catch(() => {})
      return { success: true, message: "Đã đối soát và mở khóa thao tác VPS. Hệ thống không gửi lại lệnh tới nhà cung cấp." }
    }),

  /**
   * Đồng bộ toàn bộ danh sách VPS từ Provider
   */
  syncAll: adminProcedure
    .input(
      z
        .object({
          site: z.string().trim().optional(),
        })
        .strict()
    )
    .mutation(async ({ input, ctx }) => {
      await connectDB()
      const res = await syncAllAdminVps(input.site)
      insertLog({
        userId: ctx.user._id,
        action: `admin_vps_sync_all: ${input.site || "ALL"}`,
        ip: ctx.ip,
      }).catch(() => {})
      return res
    }),

  /**
   * Tạo đơn hàng VPS mới thủ công cho khách hàng
   */
  create: adminProcedure
    .input(
      z
        .object({
          userId: z.string().trim().optional(),
          email: z.string().trim().optional(),
          vpsId: z.string().trim().optional(),
          remoteId: z.string().trim().min(1),
          site: z.enum(["VNCLOUD", "CLOUDNEST", "H2CLOUD"]),
          billingCycle: z.string().trim().default("monthly"),
          billingCycleDay: z.number().int().min(1).default(30),
          price: z.number().min(0).default(0),
          cost: z.number().min(0).default(0),
          ip: z.string().trim().optional(),
          username: z.string().trim().optional(),
          password: z.string().trim().optional(),
          os: z.string().trim().optional(),
          textConfig: z.string().trim().optional(),
          status: z.enum(["active", "pending", "cancel", "cancelled", "expired", "suspended", "deleted"]).optional(),
        })
        .strict()
    )
    .mutation(async ({ input, ctx }) => {
      await connectDB()
      const res = await createAdminVps(input)
      insertLog({
        userId: ctx.user._id,
        action: `admin_vps_create: #${res.id} for ${input.email || input.userId || "user"}`,
        ip: ctx.ip,
      }).catch(() => {})
      return res
    }),

  /**
   * Xóa đơn hàng VPS
   */
  delete: adminProcedure
    .input(
      z
        .object({
          id: z.string().trim().min(1),
        })
        .strict()
    )
    .mutation(async ({ input, ctx }) => {
      await connectDB()
      const res = await deleteAdminVps(input.id)
      insertLog({
        userId: ctx.user._id,
        action: `admin_vps_delete: #${input.id}`,
        ip: ctx.ip,
      }).catch(() => {})
      return res
    }),
})

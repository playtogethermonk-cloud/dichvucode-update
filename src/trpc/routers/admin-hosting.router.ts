import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { mutationLimiter, consumeRateLimit, composeKey } from "@/lib/rate-limit"
import { insertLog } from "@/services/log.service"
import { getSiteOptions, setSiteOptions } from "@/models/setting.model"
import {
  listAdminHostings,
  getAdminHostingDetail,
  updateAdminHosting,
  deleteAdminHosting,
  performAdminHostingAction,
  bulkDeleteAdminHosting,
  bulkChangePasswordAdminHosting,
  bulkSyncWhmAdminHosting,
  provisionAdminHosting,
  getAdminHostingPackages,
  searchAdminUsers,
} from "@/services/admin-hosting.service"

export const adminHostingRouter = createTRPCRouter({
  /**
   * Danh sách đơn hàng Hosting kèm thống kê summary
   */
  list: adminProcedure
    .input(
      z
        .object({
          page: z.number().int().min(1).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          search: z.string().trim().max(100).optional(),
          status: z.string().trim().max(32).optional(),
          whmServerId: z.string().trim().max(64).optional(),
          packageId: z.string().trim().max(64).optional(),
          dateFrom: z.string().trim().max(32).optional(),
          dateTo: z.string().trim().max(32).optional(),
          sortBy: z.string().trim().max(32).optional(),
          sortOrder: z.enum(["asc", "desc"]).optional(),
        })
        .strict()
    )
    .query(async ({ input }) => {
      await connectDB()
      return listAdminHostings(input)
    }),

  /**
   * Chi tiết đơn hàng Hosting (bao gồm user, package, server, provision job)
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
      return getAdminHostingDetail(input.id)
    }),

  /**
   * Cập nhật thông tin đơn hàng Hosting
   */
  update: adminProcedure
    .input(
      z
        .object({
          id: z.string().trim().min(1),
          userId: z.string().trim().optional(),
          domainName: z.string().trim().min(3).max(128).optional(),
          domain_name: z.string().trim().min(3).max(128).optional(),
          username: z.string().trim().max(32).optional(),
          password: z.string().trim().min(6).max(64).optional(),
          status: z
            .enum([
              "active",
              "expired",
              "suspended",
              "pending",
              "failed",
              "deleted",
              "cancelled",
            ])
            .optional(),
          packageId: z.string().trim().optional(),
          package_id: z.string().trim().optional(),
          whmServerId: z.string().trim().optional(),
          serverIp: z.string().trim().optional(),
          startDate: z.string().nullable().optional(),
          start_date: z.string().nullable().optional(),
          endDate: z.string().nullable().optional(),
          end_date: z.string().nullable().optional(),
          month: z.number().int().min(1).max(120).optional(),
          price: z.number().min(0).optional(),
          total: z.number().min(0).optional(),
          extend: z.number().int().min(0).max(1).optional(),
          provisioningState: z
            .enum([
              "queued",
              "blocked",
              "provider_created_db_pending",
              "active",
              "failed",
            ])
            .optional(),
          syncToCpanel: z.boolean().default(false).optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting.update", String(ctx.user._id)),
        "updateAdminHosting"
      )
      await connectDB()
      const { id, ...data } = input
      const res = await updateAdminHosting(id, data)

      await insertLog({
        userId: ctx.user._id,
        action: `Admin cập nhật đơn hàng Hosting [${id}]: domain=${input.domainName || ""}, status=${input.status || ""}`,
      })

      return res
    }),

  /**
   * Xoá đơn hàng Hosting
   */
  delete: adminProcedure
    .input(
      z
        .object({
          id: z.string().trim().min(1),
          deleteOnServer: z.boolean().default(false).optional(),
          hardDelete: z.boolean().default(false).optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting.delete", String(ctx.user._id)),
        "deleteAdminHosting"
      )
      await connectDB()
      const res = await deleteAdminHosting(input.id, {
        deleteOnServer: input.deleteOnServer,
      })

      await insertLog({
        userId: ctx.user._id,
        action: `Admin soft-delete Hosting [${input.id}]: deleteOnServer=${input.deleteOnServer ? "yes" : "no"}`,
      })

      return res
    }),

  /**
   * Thực hiện các hành động quản trị (cPanel SSO, Tạm dừng, Kích hoạt, Đổi mật khẩu...)
   */
  action: adminProcedure
    .input(
      z
        .object({
          id: z.string().trim().min(1),
          action: z.enum([
            "cpanelLogin",
            "suspend",
            "suspended",
            "unsuspend",
            "active",
            "changePassword",
            "changepassword",
            "change-password",
            "changeDomain",
            "change-domain",
            "changePackage",
            "change-package",
            "transferOwner",
            "transfer-owner",
            "syncFromWhm",
            "retryProvision",
          ]),
          data: z.record(z.string(), z.any()).optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey(`admin.hosting.action.${input.action}`, String(ctx.user._id)),
        "performAdminHostingAction"
      )
      await connectDB()
      const res = await performAdminHostingAction(input.id, input.action, input.data)

      await insertLog({
        userId: ctx.user._id,
        action: `Admin thao tác Hosting [${input.id}] - Hành động: ${input.action}`,
      })

      return res
    }),

  /**
   * Xoá hàng loạt đơn hàng Hosting
   */
  bulkDelete: adminProcedure
    .input(
      z
        .object({
          ids: z.array(z.string().trim()).min(1),
          deleteOnServer: z.boolean().default(false).optional(),
          hardDelete: z.boolean().default(false).optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting.bulk_delete", String(ctx.user._id)),
        "bulkDeleteAdminHosting"
      )
      await connectDB()
      const res = await bulkDeleteAdminHosting(input.ids, {
        deleteOnServer: input.deleteOnServer,
      })

      await insertLog({
        userId: ctx.user._id,
        action: `Admin xoá hàng loạt ${input.ids.length} đơn hàng Hosting (Thành công: ${res.succeeded}, Thất bại: ${res.failed})`,
      })

      return res
    }),

  /**
   * Đổi mật khẩu hàng loạt đơn hàng Hosting
   */
  bulkChangePassword: adminProcedure
    .input(
      z
        .object({
          ids: z.array(z.string().trim()).min(1),
          password: z.string().optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting.bulk_password", String(ctx.user._id)),
        "bulkChangePasswordAdminHosting"
      )
      await connectDB()
      const res = await bulkChangePasswordAdminHosting(input.ids, input.password)

      await insertLog({
        userId: ctx.user._id,
        action: `Admin đổi mật khẩu hàng loạt ${input.ids.length} đơn hàng Hosting (Thành công: ${res.succeeded}, Thất bại: ${res.failed})`,
      })

      return res
    }),

  /**
   * Đồng bộ WHM hàng loạt đơn hàng Hosting
   */
  bulkSyncWhm: adminProcedure
    .input(
      z
        .object({
          ids: z.array(z.string().trim()).min(1),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting.bulk_sync", String(ctx.user._id)),
        "bulkSyncWhmAdminHosting"
      )
      await connectDB()
      const res = await bulkSyncWhmAdminHosting(input.ids)

      await insertLog({
        userId: ctx.user._id,
        action: `Admin đồng bộ WHM hàng loạt ${input.ids.length} đơn hàng Hosting (Thành công: ${res.succeeded}, Thất bại: ${res.failed})`,
      })

      return res
    }),

  /**
   * Tạo mới đơn hàng Hosting (Tự động tạo trên WHM hoặc lưu thủ công)
   */
  provision: adminProcedure
    .input(
      z
        .object({
          userId: z.string().trim().min(1),
          packageId: z.string().trim().min(1),
          whmServerId: z.string().trim().optional(),
          domain: z.string().trim().min(3).max(128),
          username: z.string().trim().optional(),
          password: z.string().trim().optional(),
          serverIp: z.string().trim().optional(),
          accountServer: z.string().trim().optional(),
          months: z.number().int().min(1).max(120).default(1),
          price: z.number().min(0).optional(),
          status: z.enum(["active", "pending", "suspended"]).default("active"),
          mode: z.enum(["auto", "manual"]).default("auto"),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting.provision", String(ctx.user._id)),
        "provisionAdminHosting"
      )
      await connectDB()
      const res = await provisionAdminHosting(input)

      await insertLog({
        userId: ctx.user._id,
        action: `Admin tạo mới đơn hàng Hosting [${input.domain}] cho user [${input.userId}] - Chế độ: ${input.mode}`,
      })

      return res
    }),

  /**
   * Lấy cấu hình xoá Hosting hết hạn & link cPanel
   */
  getDeleteConfig: adminProcedure.query(async () => {
    await connectDB()
    const options = await getSiteOptions([
      "hosting_delete_after_days",
      "hosting_cpanel_link",
      "hosting_ns1",
      "hosting_ns2",
    ])
    return {
      hostingDeleteAfterDays: Number(options.hosting_delete_after_days || "3"),
      hostingCpanelLink: options.hosting_cpanel_link || "",
      hostingNs1: options.hosting_ns1 || "ns1.vnhost.vn",
      hostingNs2: options.hosting_ns2 || "ns2.vnhost.vn",
    }
  }),

  /**
   * Cập nhật cấu hình xoá Hosting hết hạn & link cPanel & Nameservers
   */
  updateDeleteConfig: adminProcedure
    .input(
      z.object({
        hostingDeleteAfterDays: z.number().int().min(0).max(3650),
        hostingCpanelLink: z.string().trim().max(500),
        hostingNs1: z.string().trim().max(255).optional(),
        hostingNs2: z.string().trim().max(255).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting.delete_config", String(ctx.user._id)),
        "updateHostingDeleteConfig"
      )
      await connectDB()

      const link = input.hostingCpanelLink.trim()
      if (link && !/^https?:\/\//i.test(link)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Link cPanel phải bắt đầu bằng http:// hoặc https://",
        })
      }

      await setSiteOptions({
        hosting_delete_after_days: String(input.hostingDeleteAfterDays),
        hosting_cpanel_link: link,
        hosting_ns1: input.hostingNs1?.trim() || "ns1.vnhost.vn",
        hosting_ns2: input.hostingNs2?.trim() || "ns2.vnhost.vn",
      })

      await insertLog({
        userId: ctx.user._id,
        action: `Admin cập nhật cấu hình Hosting: giữ lại ${input.hostingDeleteAfterDays} ngày, cPanel link=${link}, NS=${input.hostingNs1}/${input.hostingNs2}`,
      })

      return {
        success: true,
        message: "Đã lưu cấu hình Hosting thành công",
      }
    }),

  /**
   * Danh sách các gói Hosting cho form chọn
   */
  listPackages: adminProcedure.query(async () => {
    return getAdminHostingPackages()
  }),

  /**
   * Tìm kiếm khách hàng theo từ khóa
   */
  searchUsers: adminProcedure
    .input(
      z.object({
        query: z.string().default(""),
      })
    )
    .query(async ({ input }) => {
      return searchAdminUsers(input.query)
    }),
})

import { z } from "zod"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { mutationLimiter, consumeRateLimit, composeKey } from "@/lib/rate-limit"
import { insertLog } from "@/services/log.service"
import { deleteProviderConfig, listProviderConfigs, saveProviderConfig, listHostingServers, getHostingServerById, createHostingServer, updateHostingServer, toggleHostingServerStatus, deleteHostingServer } from "@/services/admin-provider-config.service"
import { getProviderProducts, getProviderOsList, getProviderBillingCycles } from "@/services/providers/vps-agency.client"

const vpsSite = z.enum(["VNCLOUD", "CLOUDNEST", "H2CLOUD"])

const configInput = z.object({
  kind: z.enum(["whm", "vps_agency", "proxy_agency"]),
  site: z.string().trim().min(2).max(32),
  label: z.string().trim().max(191).nullable().optional(),
  host: z.string().trim().max(500).nullable().optional(),
  username: z.string().trim().max(191).nullable().optional(),
  password: z.string().max(4096).optional(),
  apiUsername: z.string().trim().max(191).nullable().optional(),
  apiApp: z.string().trim().max(191).nullable().optional(),
  apiSecret: z.string().max(4096).optional(),
  apiKey: z.string().max(4096).optional(),
  apiKeyHeader: z.string().trim().max(64).optional(),
  authToken: z.string().max(4096).optional(),
  enabled: z.boolean().default(true),
}).strict()

export const adminProviderConfigRouter = createTRPCRouter({
  previewVpsCatalog: adminProcedure.input(z.object({ site: vpsSite }).strict()).query(async ({ input }) => {
    await connectDB()
    const [products, operatingSystems, billingCycles] = await Promise.all([
      getProviderProducts(input.site),
      getProviderOsList(input.site),
      getProviderBillingCycles(input.site),
    ])
    return { site: input.site, products, operatingSystems, billingCycles }
  }),
  list: adminProcedure.query(async () => {
    await connectDB()
    return listProviderConfigs()
  }),
  save: adminProcedure.input(configInput).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.provider-config.save", String(ctx.user._id)), "saveProviderConfig")
    await connectDB()
    const result = await saveProviderConfig(input)
    insertLog({ userId: ctx.user._id, action: `Cập nhật provider ${input.kind}/${input.site}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  delete: adminProcedure.input(z.object({ kind: z.enum(["whm", "vps_agency", "proxy_agency"]), site: z.string().trim().min(1).max(32) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.provider-config.delete", String(ctx.user._id)), "deleteProviderConfig")
    await connectDB()
    const result = await deleteProviderConfig(input.kind, input.site)
    insertLog({ userId: ctx.user._id, action: `Xóa provider ${input.kind}/${input.site}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  listHostingServers: adminProcedure
    .input(
      z
        .object({
          ip: z.string().nullish(),
          username: z.string().nullish(),
          createGettime: z.string().nullish(),
          shortByDate: z.string().nullish(),
          page: z.number().int().min(1).default(1),
          limit: z.number().int().min(1).max(1000).default(10),
        })
        .optional()
    )
    .query(async ({ input }) => {
      await connectDB()
      return listHostingServers(input ?? {})
    }),
  getHostingServer: adminProcedure
    .input(z.object({ id: z.string().min(1) }).strict())
    .query(async ({ input }) => {
      await connectDB()
      return getHostingServerById(input.id)
    }),
  createHostingServer: adminProcedure
    .input(
      z
        .object({
          ip: z.string().trim().min(1, "Vui lòng nhập IP máy chủ"),
          username: z.string().trim().min(1, "Vui lòng nhập tài khoản"),
          password: z.string().min(1, "Vui lòng nhập mật khẩu"),
          status: z.number().int().min(0).max(1).default(0),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting-server.create", String(ctx.user._id)),
        "createHostingServer"
      )
      await connectDB()
      const result = await createHostingServer(input)
      insertLog({
        userId: ctx.user._id,
        action: `Thêm máy chủ hosting WHM: ${input.ip}`,
        ip: ctx.ip,
      }).catch(() => {})
      return result
    }),
  updateHostingServer: adminProcedure
    .input(
      z
        .object({
          id: z.string().min(1),
          ip: z.string().trim().min(1, "Vui lòng nhập IP máy chủ"),
          username: z.string().trim().min(1, "Vui lòng nhập tài khoản"),
          password: z.string().optional().nullable(),
          status: z.number().int().min(0).max(1),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting-server.update", String(ctx.user._id)),
        "updateHostingServer"
      )
      await connectDB()
      const result = await updateHostingServer(input)
      insertLog({
        userId: ctx.user._id,
        action: `Cập nhật máy chủ hosting WHM: ${input.ip}`,
        ip: ctx.ip,
      }).catch(() => {})
      return result
    }),
  toggleHostingServerStatus: adminProcedure
    .input(
      z
        .object({
          id: z.string().min(1),
          status: z.number().int().min(0).max(1),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting-server.toggle", String(ctx.user._id)),
        "toggleHostingServerStatus"
      )
      await connectDB()
      const result = await toggleHostingServerStatus(input.id, input.status)
      insertLog({
        userId: ctx.user._id,
        action: `Đổi trạng thái máy chủ hosting ID ${input.id} sang ${input.status}`,
        ip: ctx.ip,
      }).catch(() => {})
      return result
    }),
  deleteHostingServer: adminProcedure
    .input(z.object({ id: z.string().min(1) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey("admin.hosting-server.delete", String(ctx.user._id)),
        "deleteHostingServer"
      )
      await connectDB()
      const result = await deleteHostingServer(input.id)
      insertLog({
        userId: ctx.user._id,
        action: `Xóa máy chủ hosting ID ${input.id}`,
        ip: ctx.ip,
      }).catch(() => {})
      return result
    }),
})

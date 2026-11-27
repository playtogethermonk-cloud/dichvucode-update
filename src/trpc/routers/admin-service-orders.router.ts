import { z } from "zod"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import {
  getAdminServiceProvisionSummary,
  listAdminServiceOrders,
  listAdminServiceProvisionJobs,
} from "@/services/admin-service-orders.service"
import {
  listProvisioningRecovery,
  retryProvisioningRecovery,
  resolveProvisioningRecovery,
} from "@/services/provisioning-recovery.service"

const pageInput = z
  .object({
    page: z.number().int().min(1).default(1),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict()

export const adminServiceOrdersRouter = createTRPCRouter({
  listOrders: adminProcedure
    .input(
      pageInput.extend({
        serviceType: z.enum(["hosting", "vps"]).optional(),
        status: z.string().trim().max(32).optional(),
        provisioningState: z.string().trim().max(64).optional(),
      })
    )
    .query(async ({ input }) => {
      await connectDB()
      return listAdminServiceOrders(input)
    }),

  listJobs: adminProcedure
    .input(
      pageInput.extend({
        status: z.enum(["pending", "running", "retry", "done", "failed"]).optional(),
      })
    )
    .query(async ({ input }) => {
      await connectDB()
      return listAdminServiceProvisionJobs(input)
    }),

  summary: adminProcedure.query(async () => {
    await connectDB()
    return getAdminServiceProvisionSummary()
  }),

  listRecovery: adminProcedure
    .input(
      pageInput.extend({
        status: z.string().trim().optional(),
        kind: z.string().trim().optional(),
        search: z.string().trim().optional(),
      })
    )
    .query(async ({ input }) => {
      await connectDB()
      return listProvisioningRecovery(input)
    }),

  retryRecovery: adminProcedure
    .input(
      z.object({
        id: z.string().trim().min(1),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await connectDB()
      return retryProvisioningRecovery(input.id, String(ctx.user?._id || ""))
    }),

  resolveRecovery: adminProcedure
    .input(
      z.object({
        id: z.string().trim().min(1),
        note: z.string().trim().max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await connectDB()
      return resolveProvisioningRecovery(input.id, input.note, String(ctx.user?._id || ""))
    }),
})

/**
 * GET /api/agency/hosting/products
 * Danh mục Hosting và các chu kỳ đã cấu hình trong VNHost.
 */
import type { NextRequest } from "next/server"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { listHostingCyclesForUi } from "@/services/hosting-durations.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(120).optional(),
})

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  const url = new URL(req.url)
  const parsed = querySchema.safeParse({
    page: url.searchParams.get("page") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
  })
  if (!parsed.success) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Tham số truy vấn không hợp lệ" })
  }

  await connectDB()
  const { page, limit, search } = parsed.data
  const query: Record<string, unknown> = {
    active: true,
    "features.serviceType": { $ne: "vps" },
    "features.type": { $ne: "vps" },
  }
  if (search) query.name = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" }

  const [total, packages] = await Promise.all([
    LegacyHostingPackage.countDocuments(query),
    LegacyHostingPackage.find(query)
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ])

  const items = await Promise.all(
    (packages as any[]).map(async (pkg) => ({
      id: String(pkg._id),
      packageId: String(pkg.legacyId),
      name: String(pkg.name || ""),
      description: pkg.description ?? null,
      diskMb: pkg.diskMb == null ? null : Number(pkg.diskMb),
      bandwidthGb: pkg.bandwidthGb == null ? null : Number(pkg.bandwidthGb),
      features: pkg.features && typeof pkg.features === "object" ? pkg.features : {},
      cycles: await listHostingCyclesForUi(String(pkg.legacyId), Number(pkg.price || 0)),
    }))
  )

  return apiSuccess(
    {
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    },
    { requestId: ctx.requestId }
  )
}, { scope: "hosting:read" })

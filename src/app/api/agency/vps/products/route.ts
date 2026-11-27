/** GET /api/agency/vps/products — danh mục VPS lấy từ dữ liệu gói nội bộ. */
import type { NextRequest } from "next/server"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { LegacyVpsPlan } from "@/models/legacy-vps.model"
import { BILLING_CYCLE_LABELS, BILLING_CYCLE_ORDER } from "@/lib/vps-catalog"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  site: z.enum(["VNCLOUD", "CLOUDNEST", "H2CLOUD"]).optional(),
  search: z.string().trim().max(120).optional(),
})

function toPlanDto(plan: any) {
  const metadata = plan.metadata || {}
  const price = Number(plan.price || 0)
  const sourcePrice = Number(plan.sourcePrice || 0)
  const ratio = sourcePrice > 0 && price > 0 ? price / sourcePrice : 1
  const pricing: Record<string, { billingCycle: string; label: string; months: number; amount: number }> = {}
  for (const cycle of BILLING_CYCLE_ORDER) {
    const months = BILLING_CYCLE_LABELS[cycle]?.months || 1
    const alternate = cycle === "semiannually" ? "semi_annually" : cycle
    const custom = metadata?.price?.[cycle]?.amount ?? metadata?.price?.[alternate]?.amount
    const source = metadata?.pricing?.[cycle]?.amount ?? metadata?.pricing?.[alternate]?.amount
    const amount = custom != null
      ? Number(custom)
      : source != null
        ? Math.round(Number(source) * ratio)
        : Math.round(price * months)
    pricing[cycle] = { billingCycle: cycle, label: BILLING_CYCLE_LABELS[cycle]?.label || cycle, months, amount }
  }
  return {
    id: String(plan._id),
    packageId: String(plan.legacyId || plan._id),
    slug: plan.slug || null,
    name: String(plan.name || ""),
    providerProductId: plan.metadata?.product_id ?? plan.providerProductId ?? plan.providerProduct?.id ?? null,
    site: String(plan.providerSite || metadata.site || "").toUpperCase(),
    cpu: Number(plan.cpuCores || 0),
    ram: plan.ramMb == null ? null : Math.round(Number(plan.ramMb) / 1024),
    disk: plan.storageGb == null ? null : Number(plan.storageGb),
    bandwidthGb: plan.bandwidthGb == null ? null : Number(plan.bandwidthGb),
    description: String(metadata.description || plan.description || ""),
    monthlyPrice: price,
    pricing,
  }
}

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  const url = new URL(req.url)
  const parsed = querySchema.safeParse({
    page: url.searchParams.get("page") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    site: url.searchParams.get("site") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
  })
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Tham số truy vấn không hợp lệ" })

  await connectDB()
  const { page, limit, site, search } = parsed.data
  const filter: Record<string, any> = { visible: { $ne: false } }
  if (site) filter.$or = [{ providerSite: site }, { "metadata.site": site }]
  if (search) filter.name = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" }

  const [total, plans] = await Promise.all([
    LegacyVpsPlan.countDocuments(filter),
    LegacyVpsPlan.find(filter).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
  ])
  return apiSuccess({
    items: (plans as any[]).map(toPlanDto),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  }, { requestId: ctx.requestId })
}, { scope: "vps:read" })

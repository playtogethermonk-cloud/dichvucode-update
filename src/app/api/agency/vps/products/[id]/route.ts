/** GET /api/agency/vps/products/:id — chi tiết gói theo Mongo ID, legacy ID, slug hoặc provider product ID. */
import type { NextRequest } from "next/server"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { LegacyVpsPlan } from "@/models/legacy-vps.model"
import { BILLING_CYCLE_LABELS, BILLING_CYCLE_ORDER } from "@/lib/vps-catalog"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const id = decodeURIComponent(req.nextUrl.pathname.split("/").pop() || "").trim()
  if (!id || id.length > 128) throw new TRPCError({ code: "BAD_REQUEST", message: "Mã gói không hợp lệ" })
  const numericId = Number(id)
  const clauses: Record<string, unknown>[] = [
    { legacyId: id }, { providerProductId: id }, { slug: id }, { "metadata.product_id": id },
  ]
  if (!Number.isNaN(numericId)) clauses.push({ "metadata.product_id": numericId }, { package_id: numericId })
  let plan: any = null
  if (Types.ObjectId.isValid(id)) plan = await LegacyVpsPlan.findOne({ _id: id, visible: { $ne: false } }).lean()
  if (!plan) plan = await LegacyVpsPlan.findOne({ visible: { $ne: false }, $or: clauses }).lean()
  if (!plan) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy gói VPS" })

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
    pricing[cycle] = {
      billingCycle: cycle,
      label: BILLING_CYCLE_LABELS[cycle]?.label || cycle,
      months,
      amount: custom != null ? Number(custom) : source != null ? Math.round(Number(source) * ratio) : Math.round(price * months),
    }
  }

  return apiSuccess({
    id: String(plan._id),
    packageId: String(plan.legacyId || plan._id),
    slug: plan.slug || null,
    name: String(plan.name || ""),
    providerProductId: metadata.product_id ?? plan.providerProductId ?? plan.providerProduct?.id ?? null,
    site: String(plan.providerSite || metadata.site || "").toUpperCase(),
    cpu: Number(plan.cpuCores || 0),
    ram: plan.ramMb == null ? null : Math.round(Number(plan.ramMb) / 1024),
    disk: plan.storageGb == null ? null : Number(plan.storageGb),
    bandwidthGb: plan.bandwidthGb == null ? null : Number(plan.bandwidthGb),
    description: String(metadata.description || plan.description || ""),
    monthlyPrice: price,
    pricing,
  }, { requestId: ctx.requestId })
}, { scope: "vps:read" })

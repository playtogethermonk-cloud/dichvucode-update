import { TRPCError } from "@trpc/server"
import { MarketCategoryPolicy } from "@/features/marketplace/v4-models"
import { getExtraFlags } from "@/features/marketplace/extension-guards"
import type mongoose from "mongoose"
/** Absent policy means the existing category stays valid; explicit policy is enforced server-side. */
export async function enforceV4CategoryPolicy(category: string, action: "WHOLESALE" | "NEGOTIATE" | "MILESTONE" | "PRODUCT",
  quantity = 1, warrantyHours = 0, manualHours = 24, session?: mongoose.ClientSession) {
  const flags = await getExtraFlags(session)
  if (!flags.qualityPolicies)
    return
  const q = MarketCategoryPolicy.findOne({ category })
  if (session)
    q.session(session)
  const policy = await q.lean()
  if (!policy)
    return
  if (!policy.enabled || quantity > policy.maxQuantity || warrantyHours < policy.minWarrantyHours || manualHours > policy.maxManualHours)
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không đáp ứng chính sách danh mục" })
if (action === "WHOLESALE" && !policy.wholesaleAllowed || action === "NEGOTIATE" && !policy.negotiationAllowed || action === "MILESTONE" && !policy.milestoneAllowed)
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Danh mục không cho phép tính năng này" })
}

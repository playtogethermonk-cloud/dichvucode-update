import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { calculateSmmQuote, smmMode } from "@/lib/smm/core"
import { makeSmmBatchPlan, sumPlannedVnd, type SmmPlanInput } from "@/lib/smm/batch-plan"
import { SmmProvider } from "@/models/smm-provider.model"
import { SmmService } from "@/models/smm-service.model"
import { getUserSmmTier, priceMarkupForTier } from "./pricing.service"

export async function previewSmmBatch(userId: string, input: Pick<SmmPlanInput, "links" | "quantityPerLink" | "runs" | "intervalMinutes" | "startAt"> & { serviceId: string }) {
  if (smmMode(process.env.SMM_MODE) === "disabled") throw new TRPCError({ code: "FORBIDDEN", message: "SMM đang tắt" })
  await connectDB()
  if (!Types.ObjectId.isValid(input.serviceId)) throw new TRPCError({ code: "BAD_REQUEST", message: "ID dịch vụ không hợp lệ" })
  const service = await SmmService.findOne({ _id: new Types.ObjectId(input.serviceId), available: true, visible: true }).lean()
  if (!service || service.type !== "Default") throw new TRPCError({ code: "BAD_REQUEST", message: "Xem trước batch chỉ hỗ trợ dịch vụ Default đã duyệt" })
  const provider = await SmmProvider.findOne({ _id: service.providerId, enabled: true }).lean()
  if (!provider) throw new TRPCError({ code: "BAD_REQUEST", message: "Nhà cung cấp không hoạt động" })
  const tier = await getUserSmmTier(userId)
  const markupBps = priceMarkupForTier(provider, tier)
  const lines = makeSmmBatchPlan({ ...input, minQuantity: service.min, maxQuantity: service.max })
  const priced = sumPlannedVnd(lines, quantity => calculateSmmQuote({
    sourceRatePerThousand: service.ratePerThousand, fxVndPerCurrency: provider.fxVndPerCurrency,
    quantity, markupBps,
  }))
  return {
    serviceId: String(service._id), serviceName: service.name, pricingTier: tier,
    links: input.links.length, runsPerLink: input.runs, totalQuantity: input.quantityPerLink * input.links.length,
    totalVnd: priced.totalVnd, orderCount: priced.lines.length,
    lines: priced.lines, indicative: true as const, checkoutEnabled: false as const,
    note: "Chỉ lập lịch và báo giá. Không tạo đơn, job hoặc giữ tiền; giá có thể thay đổi trước khi mua.",
  }
}

/** Read-only SMM-specific AI. Explicit opt-in only; never creates, dispatches or pays for orders. */
import { TRPCError } from "@trpc/server"
import { smmAiFeatureEnabled, smmCatalogForAi, smmCommentDraftSystemPrompt,
  smmConsultSystemPrompt, parseSmmCommentDrafts } from "@/lib/smm/ai-assistant"
import { listSmmCatalog } from "./catalog.service"
import { runSmmScopedAi } from "@/services/ai.service"
import { looksLikeInjection } from "@/lib/ai/system-prompt"

function assertFeature(flag: string | undefined): void {
  if (!smmAiFeatureEnabled(process.env.SMM_MODE, flag)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Tính năng AI SMM chưa được mở" })
  }
}
function validateSafeUserText(input: string, max: number) {
  if (!input.trim() || input.length > max || looksLikeInjection(input)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Nội dung yêu cầu AI không hợp lệ" })
  }
}

export async function consultSmmAi(userId: string, ip: string, question: string) {
  assertFeature(process.env.SMM_AI_CONSULT_ENABLED)
  validateSafeUserText(question, 500)
  const catalog = await listSmmCatalog(userId) // Only public, enabled services, priced for this user.
  const result = await runSmmScopedAi({ userId, ip, mode: "consult", maxTokens: 450,
    systemPrompt: smmConsultSystemPrompt(smmCatalogForAi(catalog, question)), message: question.trim() })
  return { answer: result, indicative: true as const, automaticOrder: false as const }
}

export async function draftSmmComments(userId: string, ip: string,
  input: { brief: string; count: number; language: "vi" | "en"; serviceId?: string }) {
  assertFeature(process.env.SMM_AI_DRAFT_ENABLED)
  validateSafeUserText(input.brief, 400)
  const catalog = await listSmmCatalog(userId)
  const selected = input.serviceId ? catalog.find(s => s.id === input.serviceId) : undefined
  if (input.serviceId && !selected) throw new TRPCError({ code: "BAD_REQUEST", message: "Dịch vụ không có trong danh mục công khai" })
  const safeTopic = input.brief.trim()
  const message = JSON.stringify({ topic: safeTopic,
    serviceName: selected?.name.slice(0, 120) ?? null, serviceType: selected?.type ?? null })
  const generated = await runSmmScopedAi({ userId, ip, mode: "draft", maxTokens: 550,
    systemPrompt: smmCommentDraftSystemPrompt(input.count, input.language), message })
  let drafts: string[]
  try { drafts = parseSmmCommentDrafts(generated, input.count) }
  catch { throw new TRPCError({ code: "UNPROCESSABLE_CONTENT", message: "AI chưa tạo được bản nháp hợp lệ. Hãy thử lại." }) }
  return { drafts, requiresManualReview: true as const, posted: false as const }
}

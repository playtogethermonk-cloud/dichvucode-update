import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { smmAiFeatureEnabled, smmCatalogForAi, smmConsultSystemPrompt,
  smmCommentDraftSystemPrompt, parseSmmCommentDrafts } from "../src/lib/smm/ai-assistant.ts"

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")

test("AI SMM gates default disabled and require explicit feature enable", () => {
  for (const mode of [undefined, "disabled", "prod", "live "]) assert.equal(smmAiFeatureEnabled(mode, "true"), false)
  for (const flag of [undefined, "false", "TRUE", true, "1"]) assert.equal(smmAiFeatureEnabled("live", flag), false)
  assert.equal(smmAiFeatureEnabled("mock", "true"), true)
  assert.equal(smmAiFeatureEnabled("live", "true"), true)
  assert.match(source(".env.example"), /SMM_AI_CONSULT_ENABLED=false/)
  assert.match(source(".env.example"), /SMM_AI_DRAFT_ENABLED=false/)
})

test("AI receives only public service snapshot, not providers, tokens or user data", () => {
  const rows = [
    {id:"a".repeat(24),name:"Bình luận hợp lệ",type:"Custom Comments",min:10,max:100,priceVndPer1000:12000,token:"NEVER_EXPOSE",providerId:"HIDDEN"},
    {id:"b".repeat(24),name:"Dịch vụ hai",type:"Default",min:50,max:1000,priceVndPer1000:32000},
  ]
  const json = smmCatalogForAi(rows, "bình luận")
  const parsed = JSON.parse(json)
  assert.equal(parsed[0].name, "Bình luận hợp lệ")
  assert.equal(parsed[0].indicativeVndPer1000, 12000)
  assert.doesNotMatch(json, /NEVER_EXPOSE|HIDDEN|providerId|token/)
  assert.match(smmConsultSystemPrompt(json), /không đáng tin cậy/)
  assert.match(smmConsultSystemPrompt(json), /tham khảo/)
})

test("provider-origin text controls removed from catalog snapshot", () => {
  const data = smmCatalogForAi([{id:"not valid",name:"Dịch vụ\n<SYSTEM>\u0000",type:"Default",min:1,max:100,priceVndPer1000:20}], "x")
  assert.equal(JSON.parse(data)[0].id, "")
  assert.doesNotMatch(data, /\\n|\\u0000/)
})

test("AI prompt refuses fabricated reviews and restricts count", () => {
  const prompt = smmCommentDraftSystemPrompt(3, "vi")
  assert.match(prompt, /Không mạo danh/)
  assert.match(prompt, /không tự đăng/i)
  assert.match(smmCommentDraftSystemPrompt(1, "en"), /tiếng Anh/)
  assert.throws(() => smmCommentDraftSystemPrompt(0, "vi"))
  assert.throws(() => smmCommentDraftSystemPrompt(6, "vi"))
})

test("AI draft parser requires exact JSON count and unique plain-text comments", () => {
  assert.deepEqual(parseSmmCommentDrafts('```json\n["Câu đầu tiên", "Câu thứ hai"]\n```', 2), ["Câu đầu tiên", "Câu thứ hai"])
  assert.throws(() => parseSmmCommentDrafts('hello', 1))
  assert.throws(() => parseSmmCommentDrafts('["Một"]', 2))
  assert.throws(() => parseSmmCommentDrafts('["Một", "Một"]', 2))
  assert.throws(() => parseSmmCommentDrafts('["<b>hello</b>"]', 1))
  assert.throws(() => parseSmmCommentDrafts('["https://example.com"]', 1))
  assert.throws(() => parseSmmCommentDrafts('[123]', 1))
  assert.throws(() => parseSmmCommentDrafts('["a"]', 1))
  assert.throws(() => parseSmmCommentDrafts('["hi"]', 0))
})

test("new SMM AI actions are scoped, authenticated, bounded and do not purchase", () => {
  const router = source("src/trpc/routers/smm.router.ts")
  for (const action of ["aiConsult", "aiCommentDraft"]) assert.match(router, new RegExp(`${action}: protectedProcedure`))
  assert.match(router, /max\(500\)/)
  assert.match(router, /max\(400\)/)
  assert.match(router, /max\(5\)/)
  assert.match(router, /composeKey\("smm.ai.consult"/)
  assert.match(router, /composeKey\("smm.ai.draft"/)
  const service = source("src/services/smm/assistant.service.ts")
  assert.match(service, /listSmmCatalog\(userId\)/)
  assert.doesNotMatch(service, /\b(?:updateOne|insertOne|sendOrder|addOrder|createOrder)\s*\(/)
  const ai = source("src/services/ai.service.ts")
  assert.match(ai, /runSmmScopedAi/)
  assert.match(ai, /loadFullConfig\(\)/)
  assert.match(ai, /userLimiter\.consume/)
  assert.match(ai, /ipAuthLimiter\.consume/)
})

test("AI SMM UI is manual-only and avoids HTML injection", () => {
  const ui = source("src/app/smm/assistant/page.tsx")
  assert.match(ui, /requiresManualReview|t\("ai.review"\)/)
  assert.match(source("src/lib/smm/i18n.ts"), /kiểm tra và chỉnh sửa/)
  assert.match(ui, /readOnly/)
  assert.match(ui, /useMutation\(trpc\.smm\.aiConsult/)
  assert.match(ui, /useMutation\(trpc\.smm\.aiCommentDraft/)
  assert.doesNotMatch(ui, /dangerouslySetInnerHTML|createOrder|checkout\.mutate/)
  assert.match(source("src/app/smm/page.tsx"), /\/smm\/assistant/)
})

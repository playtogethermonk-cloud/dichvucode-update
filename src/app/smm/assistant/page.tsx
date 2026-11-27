"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { useSmmLocale } from "@/components/smm/SmmLocaleProvider"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"

/** AI may only answer with published catalog data or draft text; never places orders. */
export default function SmmAssistantPage() {
  const trpc = useTRPC()
  const { t } = useSmmLocale()
  const info = useQuery(trpc.smm.info.queryOptions())
  const catalog = useQuery({ ...trpc.smm.catalog.queryOptions(), enabled: Boolean(info.data && info.data.mode !== "disabled") })
  const [question, setQuestion] = useState("")
  const [brief, setBrief] = useState("")
  const [count, setCount] = useState(3)
  const [language, setLanguage] = useState<"vi" | "en">("vi")
  const [serviceId, setServiceId] = useState("")
  const consult = useMutation(trpc.smm.aiConsult.mutationOptions())
  const draft = useMutation(trpc.smm.aiCommentDraft.mutationOptions())
  return <MarketAppFrame><main className="mx-auto max-w-3xl space-y-5 p-4">
    <MarketHeading title={t("ai.title")} subtitle={t("ai.subtitle")} />
    <Link href="/smm" className="text-sm underline">{t("ai.back")}</Link>
    <p className="rounded-lg border p-3 text-sm">Giá AI đưa ra chỉ mang tính tham khảo và có thể thay đổi; hãy dùng công cụ báo giá trên trang SMM trước khi quyết định.</p>
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="text-lg font-semibold">{t("ai.consult")}</h2>
      {info.data && !info.data.aiConsultEnabled && <p role="status" className="text-sm text-muted-foreground">Quản trị viên chưa bật AI tư vấn SMM.</p>}
      <label className="block text-sm" htmlFor="smm-ai-question">Câu hỏi về dịch vụ
        <textarea id="smm-ai-question" rows={3} maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)}
          className="mt-1 w-full rounded-md border bg-background px-3 py-2" placeholder="Ví dụ: Dịch vụ nào đang hiển thị và giá tham khảo?" />
      </label>
      <button type="button" disabled={!info.data?.aiConsultEnabled || consult.isPending || question.trim().length < 3}
        onClick={() => consult.mutate({ question: question.trim() })} className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">{consult.isPending ? "Đang tư vấn…" : t("ai.ask")}</button>
      {consult.error && <p role="alert" className="text-sm text-destructive">{consult.error.message}</p>}
      {consult.data && <div className="whitespace-pre-wrap rounded-md bg-muted p-3 text-sm" role="status">{consult.data.answer}</div>}
    </section>
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="text-lg font-semibold">{t("ai.draft")}</h2>
      {info.data && !info.data.aiDraftEnabled && <p role="status" className="text-sm text-muted-foreground">Quản trị viên chưa bật tạo bản nháp SMM.</p>}
      <label className="block text-sm" htmlFor="smm-ai-service">Dịch vụ liên quan (không bắt buộc)
        <select id="smm-ai-service" value={serviceId} onChange={e=>setServiceId(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2">
          <option value="">Không chọn</option>{catalog.data?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="block text-sm" htmlFor="smm-ai-brief">Chủ đề bình luận
        <textarea id="smm-ai-brief" rows={3} maxLength={400} value={brief} onChange={e=>setBrief(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2"
          placeholder="Mô tả chủ đề, không cung cấp mật khẩu, API key hay thông tin cá nhân" />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="text-sm" htmlFor="smm-ai-count">Số bản nháp
          <select id="smm-ai-count" className="ml-2 rounded border bg-background p-2" value={count} onChange={e=>setCount(Number(e.target.value))}>
            {[1,2,3,4,5].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <label className="text-sm" htmlFor="smm-ai-lang">Ngôn ngữ
          <select id="smm-ai-lang" className="ml-2 rounded border bg-background p-2" value={language} onChange={e=>setLanguage(e.target.value as "vi" | "en")}>
            <option value="vi">Tiếng Việt</option><option value="en">English</option>
          </select>
        </label>
      </div>
      <button type="button" disabled={!info.data?.aiDraftEnabled || draft.isPending || brief.trim().length < 3}
        onClick={() => draft.mutate({ brief: brief.trim(), count, language, serviceId: serviceId || undefined })}
        className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">{draft.isPending ? "Đang soạn…" : t("ai.create")}</button>
      {draft.error && <p role="alert" className="text-sm text-destructive">{draft.error.message}</p>}
      {draft.data && <div className="space-y-2" role="status"><p className="font-semibold">{t("ai.review")}</p>
        {draft.data.drafts.map((comment, index) => <textarea key={`${index}-${comment}`} readOnly rows={2} aria-label={`Bản nháp ${index+1}`} value={comment}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm" />)}
        <p className="text-xs text-muted-foreground">{t("ai.manualOnly")}</p>
      </div>}
    </section>
  </main></MarketAppFrame>
}

"use client"
/** Private admin panel; notes and drafts never enter user TicketMessage until explicit Send. */
import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { appendTicketDraft } from "@/lib/ticket-admin-tools"

interface Props { ticketId: string; draft: string; onDraftChange: (value: string) => void }
export function AdminTicketHelpers({ ticketId, draft, onDraftChange }: Props) {
  const trpc = useTRPC()
  const config = useQuery(trpc.adminTicket.helpersConfig.queryOptions())
  const enabled = Boolean(config.data?.enabled)
  const templates = useQuery({ ...trpc.adminTicket.helperTemplates.queryOptions(), enabled })
  const notes = useQuery({ ...trpc.adminTicket.helperNotes.queryOptions({ ticketId }), enabled: enabled && /^[a-f0-9]{24}$/i.test(ticketId) })
  const [templateId, setTemplateId] = useState("")
  const [templateLabel, setTemplateLabel] = useState("")
  const [templateText, setTemplateText] = useState("")
  const [note, setNote] = useState("")
  const [language, setLanguage] = useState<"vi" | "en">("en")
  const [confirmed, setConfirmed] = useState(false)
  const [translated, setTranslated] = useState("")
  const [localError, setLocalError] = useState("")
  const createTemplate = useMutation(trpc.adminTicket.saveHelperTemplate.mutationOptions({ onSuccess: () => { setTemplateLabel(""); setTemplateText(""); void templates.refetch() } }))
  const disableTemplate = useMutation(trpc.adminTicket.disableHelperTemplate.mutationOptions({ onSuccess: () => { setTemplateId(""); void templates.refetch() } }))
  const addNote = useMutation(trpc.adminTicket.addHelperNote.mutationOptions({ onSuccess: () => { setNote(""); void notes.refetch() } }))
  const translate = useMutation(trpc.adminTicket.translateHelperDraft.mutationOptions({ onSuccess: result => setTranslated(result.translated) }))
  if (!enabled) return null
  const selected = templates.data?.find(t => t.id === templateId)
  const applyDraft = (text: string) => {
    try { onDraftChange(appendTicketDraft(draft, text)); setLocalError("") }
    catch (error) { setLocalError(error instanceof Error ? error.message : "Bản nháp vượt giới hạn") }
  }
  return <section className="space-y-4 rounded-xl border p-4" aria-label="Công cụ nội bộ Ticket">
    <h2 className="font-semibold">Công cụ hỗ trợ Ticket – chỉ dành cho Admin</h2>
    <p className="text-xs text-muted-foreground">Mẫu và AI chỉ chèn vào bản nháp. Không tự gửi tin cho khách. Ghi chú nội bộ không xuất hiện trong Ticket của khách.</p>
    <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
      <label className="text-sm">Mẫu trả lời
        <select value={templateId} onChange={e=>setTemplateId(e.target.value)} className="mt-1 block w-full rounded border bg-background p-2">
          <option value="">Chọn mẫu…</option>{templates.data?.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </label>
      <button type="button" disabled={!selected} onClick={()=>selected && applyDraft(selected.content)} className="self-end rounded border p-2 text-sm disabled:opacity-50">Chèn vào nháp</button>
      <button type="button" disabled={!selected || disableTemplate.isPending} onClick={()=>templateId && disableTemplate.mutate({id:templateId})} className="self-end rounded border p-2 text-sm disabled:opacity-50">Ẩn mẫu</button>
    </div>
    <form className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]" onSubmit={e=>{ e.preventDefault(); createTemplate.mutate({ label: templateLabel, content: templateText }) }}>
      <label className="text-sm">Tên mẫu<input required maxLength={80} value={templateLabel} onChange={e=>setTemplateLabel(e.target.value)} className="mt-1 w-full rounded border bg-background p-2" /></label>
      <label className="text-sm">Nội dung mẫu<input required maxLength={2000} value={templateText} onChange={e=>setTemplateText(e.target.value)} className="mt-1 w-full rounded border bg-background p-2" /></label>
      <button type="submit" disabled={createTemplate.isPending} className="self-end rounded border p-2 text-sm">Lưu mẫu</button>
    </form>
    <div className="space-y-2 border-t pt-3">
      <h3 className="font-medium">Ghi chú nội bộ</h3>
      <form onSubmit={e=>{ e.preventDefault(); addNote.mutate({ticketId,content:note}) }} className="flex flex-col gap-2 sm:flex-row">
        <label className="flex-1 text-sm">Nội dung chỉ Admin đọc
          <textarea required rows={2} maxLength={1500} value={note} onChange={e=>setNote(e.target.value)} className="mt-1 w-full rounded border bg-background p-2" />
        </label>
        <button type="submit" disabled={addNote.isPending || !note.trim()} className="self-end rounded border p-2 text-sm">Lưu ghi chú</button>
      </form>
      <div className="max-h-44 space-y-2 overflow-auto text-xs">{notes.data?.map(n => <div className="rounded bg-muted p-2" key={n.id}>
        <p className="whitespace-pre-wrap break-words">{n.content}</p><span className="text-muted-foreground">{new Date(n.createdAt).toLocaleString("vi-VN")} · Admin #{n.adminId.slice(-6)}</span>
      </div>)}</div>
    </div>
    {config.data?.aiTranslateEnabled && <div className="space-y-2 border-t pt-3">
      <h3 className="font-medium">AI dịch bản nháp (không tự gửi)</h3>
      <label className="text-sm">Dịch sang
        <select className="ml-2 rounded border bg-background p-2" value={language} onChange={e=>setLanguage(e.target.value as "vi" | "en")}><option value="vi">Tiếng Việt</option><option value="en">English</option></select>
      </label>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} /> Tôi đã kiểm tra bản nháp không chứa dữ liệu cá nhân, khóa hoặc nội dung bí mật.</label>
      <button type="button" disabled={!confirmed || !draft.trim() || draft.length>1200 || translate.isPending}
        onClick={()=>{setTranslated("");translate.mutate({text:draft,targetLanguage:language,confirmNoSensitiveData:true})}}
        className="rounded border p-2 text-sm disabled:opacity-50">Dịch nháp có xác nhận</button>
      {translated && <div className="space-y-2"><p className="whitespace-pre-wrap rounded bg-muted p-2 text-sm">{translated}</p><button type="button" onClick={()=>{onDraftChange(translated);setTranslated("")}} className="rounded border p-2 text-sm">Dùng bản dịch làm nháp</button></div>}
    </div>}
    {(localError || createTemplate.error || disableTemplate.error || addNote.error || notes.error || templates.error || translate.error) && <p role="alert" className="text-sm text-destructive">{localError || createTemplate.error?.message || disableTemplate.error?.message || addNote.error?.message || notes.error?.message || templates.error?.message || translate.error?.message}</p>}
  </section>
}

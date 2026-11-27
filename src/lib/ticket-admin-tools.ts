/** Pure helpers for shared VNHOST Ticket improvements; never send messages automatically. */
export function ticketHelpersEnabled(raw: unknown): boolean { return raw === "true" }
export function cleanTicketHelperText(raw: string, max = 2000): string {
  if (raw.length > max * 3) throw new Error("Nội dung vượt quá giới hạn")
  const clean = raw.replace(/<[^>]*>/g, "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").trim()
  if (!clean || clean.length > max) throw new Error("Nội dung trống hoặc vượt giới hạn")
  return clean
}
export function appendTicketDraft(oldDraft: string, template: string): string {
  const addition = cleanTicketHelperText(template)
  const combined = [oldDraft.trim(), addition].filter(Boolean).join("\n\n")
  if (combined.length > 2000) throw new Error("Bản nháp quá 2.000 ký tự")
  return combined
}
export function sanitizeTicketTranslation(raw: string): string {
  const cleaned = cleanTicketHelperText(raw.replace(/^```[^\n]*\n?|```$/g, ""), 2000)
  // This is a translation suggestion, NOT trusted HTML or a send-ready ticket.
  if (/<|>|\b(?:https?:\/\/|javascript:)/i.test(cleaned)) throw new Error("Bản dịch không đạt kiểm tra an toàn")
  return cleaned
}

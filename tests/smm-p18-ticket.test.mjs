import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { ticketHelpersEnabled, cleanTicketHelperText, appendTicketDraft, sanitizeTicketTranslation } from "../src/lib/ticket-admin-tools.ts"
const source = p => readFileSync(new URL(`../${p}`,import.meta.url),"utf8")

test("A09 ticket helpers default disabled and sanitize plain text drafts", () => {
  for (const flag of [undefined,"TRUE","1","false",false]) assert.equal(ticketHelpersEnabled(flag), false)
  assert.equal(ticketHelpersEnabled("true"), true)
  assert.equal(cleanTicketHelperText("  <b>Xin chào</b>  "), "Xin chào")
  assert.equal(appendTicketDraft("Câu 1", "Câu 2"), "Câu 1\n\nCâu 2")
  assert.throws(() => appendTicketDraft("a".repeat(2000), "b"))
  assert.throws(() => cleanTicketHelperText("",1500))
  assert.throws(() => sanitizeTicketTranslation("https://example.com"))
  assert.equal(sanitizeTicketTranslation("```text\nHello\n```"), "Hello")
})

test("A09 notes are in a separate admin-only collection, never user message history", () => {
  const model = source("src/models/ticket-admin-tool.model.ts")
  assert.match(model, /collection: "ticket_internal_notes"/)
  assert.match(model, /collection: "ticket_quick_replies"/)
  const admin = source("src/trpc/routers/admin-ticket.router.ts")
  assert.match(admin, /helperNotes: adminProcedure/)
  assert.match(admin, /addHelperNote: adminProcedure/)
  assert.match(admin, /translateHelperDraft: adminProcedure/)
  assert.doesNotMatch(source("src/trpc/routers/ticket.router.ts"), /TicketInternalNote|helperNotes|addHelperNote/)
  assert.doesNotMatch(source("src/services/ticket.service.ts"), /TicketInternalNote/)
  assert.match(source("src/services/ticket-admin-tools.service.ts"), /Ticket\.findById/)
})

test("A09 sending and AI draft translation must be explicitly opt-in", () => {
  const s = source("src/services/ticket-admin-tools.service.ts")
  assert.match(s, /confirmNoSensitiveData/)
  assert.match(s, /TICKET_ADMIN_TRANSLATE_ENABLED/)
  assert.doesNotMatch(s, /sendTicketMessage\(/)
  const ui = source("src/components/tickets/AdminTicketHelpers.tsx")
  assert.match(ui, /Chèn vào nháp/)
  assert.match(ui, /type="checkbox"/)
  assert.doesNotMatch(ui, /trpc\.adminTicket\.reply\.mutationOptions/)
  assert.match(source(".env.example"), /TICKET_ADMIN_HELPERS_ENABLED=false/)
  assert.match(source(".env.example"), /TICKET_ADMIN_TRANSLATE_ENABLED=false/)
})

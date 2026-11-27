import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { smmNotificationsMaySend, smmCanQueueStatus, smmCanDeliverStatus,
  smmStatusNotificationCopy, smmEscapeHtml } from "../src/lib/smm/notifications.ts"

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8")
const settings = { mode: "live", checkoutEnabled: "true", deliveryEnabled: "true" }
const validStatus = { status: "COMPLETED", qaSandbox: false, eventId: "evt_20261122_001" }
const deliverable = { orderStatus: "COMPLETED", eventStatus: "COMPLETED", qaSandbox: false,
  optedIn: true, accountBanned: false, recipientVerified: true }

test("notification worker requires THREE explicit gates, sandbox cannot send", () => {
  assert.equal(smmNotificationsMaySend(settings), true)
  for (const change of [{mode:"mock"},{mode:"disabled"},{checkoutEnabled:"false"},
    {deliveryEnabled:"false"},{deliveryEnabled:undefined}]) {
    assert.equal(smmNotificationsMaySend({...settings,...change}), false)
  }
  assert.match(read(".env.example"),/SMM_NOTIFICATION_DELIVERY_ENABLED=false/)
  const service = read("src/services/smm/notification.service.ts")
  assert.match(service, /assertDeliveryGate\(\)/)
  assert.doesNotMatch(service, /export async function\s+sendSmmOrder\b/)
})

test("event admission requires explicit non-sandbox state and stable event key", () => {
  assert.equal(smmCanQueueStatus(validStatus),true)
  for (const change of [{qaSandbox:true}, {status:"UNKNOWN_UPSTREAM"},
    {status:"SUBMITTING"},{status:"RESERVED"},{eventId:"x"},
    {eventId:"bad:evt"}]) assert.equal(smmCanQueueStatus({...validStatus,...change}),false)
})

test("delivery refuses status drift, withdrawn consent, unlinked/unknown recipients and QA orders", () => {
  assert.equal(smmCanDeliverStatus(deliverable),true)
  for (const change of [{orderStatus:"PARTIAL"},{eventStatus:"UNKNOWN_UPSTREAM"},
    {qaSandbox:true},{optedIn:false},{accountBanned:true},{recipientVerified:false}]) {
    assert.equal(smmCanDeliverStatus({...deliverable,...change}),false)
  }
})

test("customer notifications contain only short order code and status, never external URLs", () => {
  const message = smmStatusNotificationCopy("COMPLETED", "abcdefabcdefabcdefabcdef")
  assert.match(message.subject,/EFABCDEF/) // last 8 chars
  assert.match(message.html,/đã hoàn tất/)
  assert.doesNotMatch(message.html,/https?:\/\//)
  assert.doesNotMatch(message.telegram,/https?:\/\//)
  assert.throws(() => smmStatusNotificationCopy("COMPLETED", "wrong-id"), /không hợp lệ/)
  assert.equal(smmEscapeHtml(`<script a="x">&`), "&lt;script a=&quot;x&quot;&gt;&amp;")
})

test("both notification models have unique ownership/event indexes, default OFF", () => {
  const prefs = read("src/models/smm-notification-preference.model.ts")
  const outbox = read("src/models/smm-notification-outbox.model.ts")
  assert.match(prefs, /schema\.index\(\{ userId: 1 \}, \{ unique: true \}\)/)
  assert.match(prefs, /emailEnabled: \{ type: Boolean, default: false \}/)
  assert.match(prefs, /telegramEnabled: \{ type: Boolean, default: false \}/)
  assert.match(outbox, /schema\.index\(\{ orderId: 1, eventId: 1, channel: 1 \}, \{ unique: true \}\)/)
  for (const s of ['"PENDING"','"SENDING"','"SENT"','"NEEDS_REVIEW"','"SUPPRESSED"']) assert.ok(outbox.includes(s))
})

test("enqueue is transaction-bound, idempotent and forbids QA rows", () => {
  const service = read("src/services/smm/notification.service.ts")
  assert.match(service, /session\?\.inTransaction\(\)/)
  assert.match(service, /qaSandbox: false/)
  assert.match(service, /\$setOnInsert:/)
  assert.match(service, /\{ upsert: true, session \}/)
  assert.match(service, /eventStatus: input\.status \}, \{/)
  assert.match(service, /if \(!pref\) return 0/)
})

test("worker does not auto-retry ambiguous delivery or expose a public send endpoint", () => {
  const service = read("src/services/smm/notification.service.ts")
  assert.match(service, /state: "PENDING"/)
  assert.match(service, /state: "SENDING"/)
  assert.match(service, /"NEEDS_REVIEW"/)
  assert.match(service, /sendRawMail\(/)
  assert.match(service, /sendTelegramUser\(/)
  assert.doesNotMatch(service, /sendTelegramUserRaw\(/)
  const routes = ["src/trpc/routers/smm.router.ts", "src/trpc/routers/admin-smm.router.ts", "src/app/api/v2/route.ts"]
  for (const route of routes) {
    assert.doesNotMatch(read(route),/processSmmNotificationOutbox|enqueueSmmStatusEvent/)
  }
})

test("user can change only personal preferences, admin sees status counts only", () => {
  const userRouter = read("src/trpc/routers/smm.router.ts")
  const adminRouter = read("src/trpc/routers/admin-smm.router.ts")
  assert.match(userRouter,/notificationPreferences: protectedProcedure/)
  assert.match(userRouter,/setNotificationPreferences: protectedProcedure/)
  assert.match(userRouter,/String\(ctx\.user\._id\)/)
  assert.match(adminRouter,/notificationOutboxSummary: adminProcedure/)
  assert.ok(read("src/app/smm/notifications/page.tsx").includes("emailEnabled"))
  assert.ok(read("src/app/adminPanel/smm/notifications/page.tsx").includes("needsReview"))
})

test("notification staging preflight is read-only and delivery remains disabled", () => {
  const source = read("scripts/smm-notification-preflight.ts")
  for (const token of ["STAGING_READ_ONLY", "smm_notification_outbox", "smm_notification_preferences", "replica set", 'SMM_NOTIFICATION_DELIVERY_ENABLED !== "false"']) {
    assert.ok(source.includes(token), `missing ${token}`)
  }
  assert.doesNotMatch(source, /createIndex|insertOne|deleteOne|dropIndex|sendRawMail|sendTelegramUser/)
})

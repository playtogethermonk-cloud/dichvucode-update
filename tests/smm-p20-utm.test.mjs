import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { normalizedUtm, utmConsentAllowed, utmDay, utmExpiry, UTM_RETENTION_DAYS } from "../src/lib/smm/utm.ts"
const src = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")
test("X07 explicit consent and opt-in flag are both mandatory", () => {
  assert.equal(utmConsentAllowed(true, "true"), true)
  for (const yes of [undefined, false, null, "true"]) assert.equal(utmConsentAllowed(yes, "true"), false)
  assert.equal(utmConsentAllowed(true, "false"), false)
  assert.equal(utmConsentAllowed(true, undefined), false)
})
test("X07 UTM slugs are bounded and contain no markup/PII", () => {
  assert.equal(normalizedUtm(" Google_ads "), "google_ads")
  for (const value of ["", "?x", "space bar", "https://evil", "a".repeat(61), "<script>"]) assert.throws(() => normalizedUtm(value))
  const now = new Date("2026-11-22T23:00:00.000Z")
  assert.equal(utmDay(now), "2026-11-22")
  assert.equal(UTM_RETENTION_DAYS, 90)
  assert.equal((utmExpiry(now).getTime() - Date.parse("2026-11-22T00:00:00.000Z")) / 86400000, 90)
})
test("X07 Mongo TTL only clears aggregate attribution; user explicitly clicks before recording", () => {
  const model = src("src/models/smm-utm-daily.model.ts")
  const service = src("src/services/smm/utm.service.ts")
  const widget = src("src/components/smm/SmmUtmConsent.tsx")
  assert.match(model, /expireAfterSeconds: 0/)
  assert.match(service, /\$inc: \{ visits: 1 \}/)
  assert.match(service, /setDefaultsOnInsert: false/)
  assert.doesNotMatch(service, /SmmWalletOperation|SmmOrder|User\.delete|deleteMany/)
  assert.match(widget, /onClick=\{\(\) => record\.mutate/)
  assert.doesNotMatch(widget, /useEffect\([^)]*record\.mutate/)
})

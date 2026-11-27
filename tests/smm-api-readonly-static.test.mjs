import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
test("API v2 retains validated reads; scoped add is outbox-only and never calls NCC synchronously", () => {
  const route = read("src/app/api/v2/route.ts")
  assert.match(route, /parseSmmV2Request\(form\)/)
  assert.match(read("src/lib/smm/api-v2-live.ts"), /parseSmmV2ReadOnlyForm\(form\)/)
  assert.match(route, /smmV2KeyCanWrite\(scopes\)/)
  assert.match(route, /reserveLiveSmmOrder\(/)
  assert.match(route, /size > 8192/)
  assert.match(route, /SmmOrder\.find\(\{ userId, _id:/)
  assert.doesNotMatch(route, /(SmmOrder\.create|SmmOrder\.update|SmmWalletOperation|callSmmProvider|deductBalance|refundBalance)/)
  assert.match(route, /start_count: null, remains: null/)
})
test("SMM keys are not legacy API keys and cannot inherit '*' scopes", () => {
  const model = read("src/models/smm-api-key.model.ts")
  const auth = read("src/services/smm/api-key.service.ts")
  assert.match(model, /collection: "smm_api_keys"/)
  assert.match(model, /keyHash:[^\n]*select: false/)
  assert.doesNotMatch(auth, /\bApiKey\b/)
  assert.match(auth, /timingSafeEqual/)
  assert.match(auth, /SmmApiRateWindow\.findOneAndUpdate/)
  assert.match(auth, /SMM_READONLY_API_ENABLED/)
  assert.match(auth, /scopes: key.scopes\?\.length \? key.scopes : \["read"\]/)
})
test("preview builds no wallet or job documents", () => {
  const service=read("src/services/smm/batch-preview.service.ts")
  assert.match(service,/makeSmmBatchPlan/)
  assert.match(service,/checkoutEnabled: false/)
  assert.doesNotMatch(service, /(SmmOrder|SmmJob|User\.update|reserveBalance|SmmWalletOperation)/)
})

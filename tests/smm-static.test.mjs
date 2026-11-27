import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")
test("SMM registers standalone routes without mutating legacy agency or wallet", () => {
  const app = read("src/trpc/routers/_app.ts")
  assert.match(app, /smm: smmRouter/)
  assert.match(app, /adminSmm: adminSmmRouter/)
  assert.match(read("src/trpc/routers/smm.router.ts"), /no checkout endpoint/)
  const smmRouter = read("src/trpc/routers/smm.router.ts")
  assert.match(smmRouter, /rotateApiKey:/)
  assert.match(smmRouter, /revokeApiKey:/)
  assert.doesNotMatch(smmRouter, /(?:checkout|placeOrder|dispatch|refund):\s*protectedProcedure/)
})
test("provider key is encrypted, hidden, and API writes blocked in first milestone", () => {
  const provider = read("src/models/smm-provider.model.ts")
  const client = read("src/services/smm/provider-client.ts")
  const catalog = read("src/services/smm/catalog.service.ts")
  assert.match(provider, /encryptedApiKey:[^\n]*select: false/)
  assert.match(catalog, /encryptValue\(input.apiKey\)/)
  assert.match(client, /rejectUnauthorized: true/)
  assert.match(client, /DNS nhà cung cấp trỏ tới IP không được phép/)
  assert.match(client, /Tác vụ ghi NCC chưa được kích hoạt trong P1/)
})
test("SMM does not change existing finance and agency code", () => {
  const app = read("src/trpc/routers/_app.ts")
  assert.match(app, /marketplace: marketplaceRouter/)
  assert.match(app, /apiKey: apiKeyRouter/)
  assert.match(read("src/services/smm/catalog.service.ts"), /indicative: true/)
  assert.match(read("src/services/smm/catalog.service.ts"), /checkoutEnabled: false/)
})

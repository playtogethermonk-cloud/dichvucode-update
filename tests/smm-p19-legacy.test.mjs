import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { canSmmLegacyStage, validateSmmLegacyCatalog } from "../src/lib/smm/legacy-import.ts"
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const sample = { format: "vnhost-smm-catalog-v1", sourceSha256: "b".repeat(64), supplierLegacyId: 2,
  categories: [{ legacyId: 1, name: "Tương tác" }],
  services: [{ legacyId: 3, categoryLegacyId: 1, name: "Kiểm thử", type: "Default", ratePerThousand: "0.4", min: 100, max: 1000000000, requiresPriceReview: true }],
}
test("A10 validates export and always quarantines catalog rows", () => {
  const out = validateSmmLegacyCatalog(sample)
  assert.equal(out.rows.length, 2)
  assert.ok(out.rows.every(x => x.status === "REVIEW"))
  assert.equal(out.rows[1].ratePerThousand, "0.4")
  assert.equal(out.rows[1].max, 1000000000)
})
test("A10 rejects surprise secrets, malformed categories and price", () => {
  assert.throws(() => validateSmmLegacyCatalog({ ...sample, users: [{ token: "xxx" }] }))
  assert.throws(() => validateSmmLegacyCatalog({ ...sample, services: [{ ...sample.services[0], api_key: "xxx" }] }))
  assert.throws(() => validateSmmLegacyCatalog({ ...sample, services: [{ ...sample.services[0], ratePerThousand: "-1" }] }))
  assert.throws(() => validateSmmLegacyCatalog({ ...sample, services: [{ ...sample.services[0], categoryLegacyId: 5 }] }))
})
test("A10 import cannot run against production database", () => {
  const safe = { nodeEnv: "development", mode: "mock", enabled: "STAGING_ONLY_I_ACCEPT", checkout: "false", expectedDb: "qa_catalog", connectedDb: "qa_catalog" }
  assert.equal(canSmmLegacyStage(safe), true)
  assert.equal(canSmmLegacyStage({ ...safe, connectedDb: "prod" }), false)
  assert.equal(canSmmLegacyStage({ ...safe, nodeEnv: "production" }), false)
  assert.equal(canSmmLegacyStage({ ...safe, checkout: "true" }), false)
})
test("A10 importer does not write live catalog or user/wallet models", () => {
  const script = source("scripts/smm-legacy-import-staging.ts")
  assert.match(script, /SmmLegacyStagedRow/)
  assert.doesNotMatch(script, /SmmService|SmmCategory|User\.update|SmmOrder/)
  assert.match(source(".env.example"), /SMM_LEGACY_IMPORT_QA_ENABLED=false/)
})

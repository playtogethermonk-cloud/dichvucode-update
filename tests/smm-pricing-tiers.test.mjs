import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { effectiveMarkupBps, assertTierDiscounts } from "../src/lib/smm/pricing.ts"
import { calculateSmmQuote } from "../src/lib/smm/core.ts"

const discounts = { vipDiscountBps: 500, ctvDiscountBps: 1000, agencyDiscountBps: 2000 }
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
test("tiers lower provider markup without discounting below supplier cost", () => {
  const markups = ["STANDARD","VIP","CTV","AGENCY"].map(t => effectiveMarkupBps(2000,t,discounts))
  assert.deepEqual(markups,[2000,1500,1000,0])
  const base = ["STANDARD","VIP","CTV","AGENCY"].map(t => calculateSmmQuote({sourceRatePerThousand:"0.5",fxVndPerCurrency:"25000",quantity:1000,markupBps:effectiveMarkupBps(2000,t,discounts)}))
  assert.deepEqual(base,[15000,14375,13750,12500])
})
test("oversized discounts only clamp markup to zero; cannot create negative prices", () => {
  const d = { vipDiscountBps: 3000, ctvDiscountBps: 5000, agencyDiscountBps: 10000 }
  for(const tier of ["VIP","CTV","AGENCY"]) assert.equal(effectiveMarkupBps(1000,tier,d),0)
})
test("tier discounts must be safe integer, ordered, and inside 0..1,000,000", () => {
  assert.doesNotThrow(() => assertTierDiscounts(discounts))
  for (const d of [
    { vipDiscountBps: 1000, ctvDiscountBps: 500, agencyDiscountBps: 2000 },
    { vipDiscountBps: 0, ctvDiscountBps: 2000, agencyDiscountBps: 1000 },
    { vipDiscountBps: -1, ctvDiscountBps: 0, agencyDiscountBps: 0 },
    { vipDiscountBps: 1.5, ctvDiscountBps: 2, agencyDiscountBps: 3 },
    { vipDiscountBps: 0, ctvDiscountBps: 0, agencyDiscountBps: 1_000_001 },
  ]) assert.throws(() => assertTierDiscounts(d))
  assert.throws(() => effectiveMarkupBps(-1,"VIP",discounts))
})
test("SMM user tier is separate collection and never alters User.role or loyalty", () => {
  const model = read("src/models/smm-customer-tier.model.ts")
  assert.match(model,/collection: "smm_customer_tiers"/)
  assert.match(model,/userId: 1.*unique: true/)
  const service = read("src/services/smm/pricing.service.ts")
  assert.match(service,/User\.exists/)
  assert.doesNotMatch(service,/User\.update/)
})
test("catalog and quote both use authenticated user tier", () => {
  const catalog = read("src/services/smm/catalog.service.ts")
  const router = read("src/trpc/routers/smm.router.ts")
  assert.match(catalog,/priceMarkupForTier\(provider, tier\)/)
  assert.match(catalog,/pricingTier: tier/)
  assert.match(router,/listSmmCatalog\(String\(ctx.user\._id\)\)/)
  assert.match(router,/getSmmQuote\(input.serviceId, input.quantity, String\(ctx.user\._id\)/)
})

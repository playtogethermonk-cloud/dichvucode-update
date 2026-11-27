import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { couponScopeAllowsPurchase } from "../src/lib/smm/coupon-scope.ts"

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")

test("SMM rejects all coupons created before SMM was added", () => {
  for (const scope of ["all", "hosting", "vps", "source-code", "website", undefined, null, ""]) {
    assert.equal(couponScopeAllowsPurchase(scope, "smm"), false, String(scope))
  }
  assert.equal(couponScopeAllowsPurchase("smm", "smm"), true)
})
test("SMM-only coupons cannot be redeemed in existing business lines", () => {
  for (const scope of ["hosting", "vps", "source-code", "domain", "website", "logo", "cronjob", "all"]) {
    assert.equal(couponScopeAllowsPurchase("smm", scope), false, scope)
  }
})
test("existing coupon eligibility remains unchanged outside SMM", () => {
  for (const scope of ["hosting", "vps", "source-code", "domain", "website", "logo", "cronjob"]) {
    assert.equal(couponScopeAllowsPurchase(scope, scope), true)
    assert.equal(couponScopeAllowsPurchase("all", scope), true)
    assert.equal(couponScopeAllowsPurchase(undefined, scope), true)
    assert.equal(couponScopeAllowsPurchase("vps", scope), scope === "vps")
  }
})
test("coupon scope is wired to shared admin model, validation and UI", () => {
  assert.match(read("src/models/coupon.model.ts"), /"vps", "smm"\], index: true/)
  assert.match(read("src/services/admin-coupon.service.ts"), /"vps", "smm"\] as const/)
  assert.match(read("src/services/coupon.service.ts"), /couponScopeAllowsPurchase\(coupon\.scope, scope\)/)
  assert.match(read("src/app/adminPanel/coupons/CouponClient.tsx"), /value: "smm", label:/)
})
test("SMM quote validates coupon for authenticated account without committing usage", () => {
  const quote = read("src/services/smm/catalog.service.ts")
  assert.match(quote, /validateCouponForUser\(userId, couponCode, originalVnd, "smm"/)
  assert.match(quote, /discountVnd: coupon\?\.discountAmount/)
  assert.match(quote, /checkoutEnabled: false/)
  const router = read("src/trpc/routers/smm.router.ts")
  assert.match(router, /String\(ctx\.user\._id\), input\.couponCode/)
  assert.match(router, /consumeRateLimit\(readLimiter/)
  assert.doesNotMatch(router, /(?:checkout|placeOrder|refund):\s*protectedProcedure/)
  assert.doesNotMatch(quote, /commitCouponUsage\(/)
})
test("SMM live purchase is blocked whenever a preview coupon is present", () => {
  const ui = read("src/app/smm/page.tsx")
  assert.match(ui, /t\("catalog.coupon"\)/)
  assert.match(read("src/lib/smm/i18n.ts"), /Mã giảm giá SMM/)
  assert.match(ui, /quote\.discountVnd/)
  assert.match(ui, /Boolean\(cleanCoupon\)/)
  assert.match(ui, /!live\.data\?\.checkoutEnabled \|\| cleanCoupon/)
})

# Phase 9 actual changed source files

Restored from checked P0/P1 safe source; diff includes *only* changes actually present on disk.

## Changed (10)
- `src/models/coupon.model.ts`
- `src/models/smm-provider.model.ts`
- `src/services/admin-coupon.service.ts`
- `src/services/coupon.service.ts`
- `src/services/smm/catalog.service.ts`
- `src/trpc/routers/smm.router.ts`
- `src/trpc/routers/admin-smm.router.ts`
- `src/app/smm/page.tsx`
- `src/app/adminPanel/smm/page.tsx`
- `src/app/adminPanel/coupons/CouponClient.tsx`

## New (13)
- `.env.example`
- `src/lib/smm/coupon-scope.ts`
- `src/lib/smm/pricing.ts`
- `src/lib/smm/currency.ts`
- `src/models/smm-customer-tier.model.ts`
- `src/models/smm-display-rate.model.ts`
- `src/services/smm/pricing.service.ts`
- `src/services/smm/currency.service.ts`
- `src/app/adminPanel/smm/pricing/page.tsx`
- `src/app/adminPanel/smm/currency/page.tsx`
- `tests/smm-coupon-scope.test.mjs`
- `tests/smm-pricing-tiers.test.mjs`
- `tests/smm-currency-display.test.mjs`

Patch (plain text, not ZIP): `docs/SMM_PHASE9_SOURCE_CHANGES.patch`

# P46 one-batch acceptance matrix — six remaining features

| Feature | Implemented source surfaces | Evidence this archive | Production acceptance | Remaining gate |
|---|---|---|---|---|
| A01 Scheduled live orders | `src/services/smm/live-batch.service.ts`, `src/models/smm-live-batch.model.ts`, `src/app/smm/plan/page.tsx`, `scripts/smm-p46-live-worker.ts` | offline plan + static integration tests | **NOT ACCEPTED** | Execute real MongoDB reservation, due worker, crash and single NCC test credentials |
| A02 Dripfeed | `src/lib/smm/batch-plan.ts`, `src/services/smm/live-batch.service.ts`, `src/services/smm/live-checkout.service.ts` (`notBefore`) | plan split + static due-time fence tests | **NOT ACCEPTED** | Validate interval and partial settlement with real replica set and scheduler |
| A03 Bulk | `src/app/smm/plan/page.tsx`, `src/trpc/routers/smm-live.router.ts`, batch/`SmmOrder`/`SmmWalletOperation`/outbox, guarded cancel | static all-or-nothing tests | **NOT ACCEPTED** | Test simultaneous checkout, 200 children, cancellation contention and wallet invariants |
| A10 Legacy import | `scripts/smm-p46-convert-legacy-orders.mjs`, `scripts/smm-p46-historical-orders.ts`, `src/lib/smm/legacy-orders.ts`, `src/models/smm-historical-order.model.ts` | dynamic converter, digest and tamper rejection tests | **NOT ACCEPTED** | Approved old source export, mapping, backup, dry-run, real DB index + import/rollback |
| A11 Child Panel | `src/services/smm/child-panel-saas.service.ts`, `src/services/smm/tenant-checkout.service.ts`, `src/app/api/child-smm/v1/route.ts`, `src/app/smm/child/page.tsx` | static gate/suspension/key fencing tests | **NOT ACCEPTED** | Cloudflare for SaaS zone/plan, DNS CNAME, actual SSL, host+IP proxy trust, tenant real order testing; no independent child-customer wallet |
| A12 Admin REST | `src/lib/smm/admin-rest.ts`, `src/app/api/admin/smm/v1/route.ts` | dynamic token/method/IP gate tests | **NOT ACCEPTED** | real admin actor & RBAC, reverse proxy trust, staging GET/POST audit tests |

**Automated tests:** `npm run test:smm:offline` 412/412, `npm run test:marketplace` 175/175. Code parse is not typechecking. **CI missing:** `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, MongoDB replica set transactions and NCC/Cloudflare integrations. These are release blockers, not deferred silent successes.

**Security and finance review:** A01–A03 reserve entire batch upfront and require due-time sends; cancellation is strictly all-unsent; A10 never touches user money or orders; A11 uses only owner wallet (tenant-specific receipts, day quota) and CAS/write-fence against a suspended tenant or revoked key; A12 only permits nonfinancial maintenance writes, no bypass of two-admin wallet release/refund.

**No production sign-off:** six features have implementation surfaces and offline tests; **0/6 are verified for production**. The larger 29-function VNHOST integration has likewise not undergone production acceptance on this source.

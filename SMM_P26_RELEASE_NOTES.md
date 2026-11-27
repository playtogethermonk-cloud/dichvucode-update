# P26 Release Notes – STAGING concurrency / rollback QA only

P26 adds optional replica-set staging tests for concurrent SMM reservations, conflicting idempotency keys, transaction rollback after wallet/order/ledger writes, and competing approvals by a second administrator. **No live provider dispatch.**

- Source: P25 plus P26 code.
- New CLI: `npm run smm:smoke:race:staging` (only if explicitly acknowledged with staging flags; modifies staging data).
- Test results: 175/175 SMM and 175/175 Marketplace passed offline; 1,117 TS/TSX parsed. Full project typecheck failed due to unavailable dependencies.
- Not verified: real MongoDB replica-set transaction tests, Next.js build, NCC connections and production checkout.
- Security: `.env` and private credentials excluded. Feature flags default OFF.
- Overall: 29/29 partially implemented, 0/29 fully accepted, 29/29 still require completion/acceptance.

**Not production-ready.** See `docs/SMM_IMPLEMENTATION_PHASE26_PROGRESS.md`.

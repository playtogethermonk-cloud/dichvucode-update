# P30 changed/new source files compared with P29

- `src/services/smm/catalog.service.ts`: fail-closed replica-set/unique-index preflight, fenced lease and atomic snapshot commit.
- `src/lib/smm/catalog-snapshot.ts`: strict staging-only gate for rollback-injection probe.
- `scripts/smm-p30-catalog-atomic-smoke.ts`: isolated MongoDB replica-set integration smoke and cleanup for synthetic provider catalog.
- `tests/smm-p22-catalog-snapshot.test.mjs`: upgrade previous static guard assertions to transaction semantics.
- `tests/smm-p30-catalog-atomic.test.mjs`: seven new tests for staging gate, rollback ordering, DB transaction and fencing invariants.
- `package.json`: staging smoke command.
- `.env.example`: two disabled/opt-in staging probe settings.

Documentation:
- `docs/SMM_IMPLEMENTATION_PHASE30_PROGRESS.md`
- `docs/SMM_P30_STATUS_29.md`
- `docs/SMM_PHASE30_CHANGED_FILES.md`
- `docs/SMM_PHASE30_DELTA_SOURCE_CHANGES.patch`
- `docs/SMM_PHASE30_SHA256_MANIFEST.txt`
- `SMM_P30_RELEASE_NOTES.md`

No changes to production checkout, wallet, direct provider write actions, SMM order API, or VNHOST auth. No real `.env`, credentials, production DB dumps or secret keys included.

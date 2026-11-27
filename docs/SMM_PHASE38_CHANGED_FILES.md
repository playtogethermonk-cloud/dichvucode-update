# P38 changes vs P37 ZIP

- `src/lib/smm/ephemeral-ci-audit.ts` — NEW independent full snapshot invariant checker
- `scripts/smm-p37-ephemeral-ci-integration.ts` — all-row CI audit and fail-before-PASS gate
- `tests/smm-p38-ci-final-audit.test.mjs` — NEW legitimate and corrupted fixture tests
- `tests/smm-p37-ephemeral-ci.test.mjs` — updated checks for complete audit, not aggregate-only
- `docs/SMM_IMPLEMENTATION_PHASE38_PROGRESS.md` — release and test evidence
- `docs/SMM_P38_STATUS_29.md` — status/remaining acceptance work
- `docs/SMM_PHASE38_CHANGED_FILES.md` — file list
- `SMM_P38_RELEASE_NOTES.md` — overview
- `docs/SMM_PHASE38_DELTA_SOURCE_CHANGES.patch` — patch from P37, generated/verified separately
- `docs/SMM_PHASE38_SHA256_MANIFEST.txt` — hash list, generated separately

Existing P37 data, source, and .env.example remain unchanged. No real .env or provider secret is included in P38.

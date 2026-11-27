# P36 → P37: changed paths

1. `.github/workflows/smm-p37-ephemeral-replica-set.yml` — MongoDB replica set CI job (new).
2. `src/lib/smm/ephemeral-ci-gate.ts` — offline, fail-closed CLI+URI gate (new).
3. `scripts/smm-p37-ephemeral-ci-integration.ts` — create synthetic users/service; execute P24/P26/P36 smoke; verify cross-run invariants (new).
4. `tests/smm-p37-ephemeral-ci.test.mjs` — six offline tests for environment and CI harness (new).
5. `package.json` — `smm:ci:staging` script (modified).
6. `docs/SMM_IMPLEMENTATION_PHASE37_PROGRESS.md` — status and execution instructions (new).
7. `docs/SMM_P37_STATUS_29.md` — full 29-function progress ledger (new).
8. `SMM_P37_RELEASE_NOTES.md` — release notes (new).
9. `docs/SMM_PHASE37_CHANGED_FILES.md` — this list (new).
10. `docs/SMM_PHASE37_DELTA_SOURCE_CHANGES.patch` — reproducible git patch against P36 (new, excluded from its own diff).
11. `docs/SMM_PHASE37_SHA256_MANIFEST.txt` — SHA256 for changed source files and patch (new, excluded from its own diff).

No existing production SMM route, checkout, wallet, NCC adapter or VNHOST identity files are modified.

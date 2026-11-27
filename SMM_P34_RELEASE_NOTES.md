# VNHOST + SMMPANEL2 P34 – Stale synthetic worker recovery fence

- C05/C06: isolate a QA worker's stale `CLAIMED` send intent only after a complete financial/identity evidence check in the SAME MongoDB transaction. Never auto-retry or settle unknown provider outcomes.
- Added bounded read-only stale-worker report and separately acknowledged, one-order manual quarantine CLI for isolated staging.
- 12 new tests: no false quarantine on fresh/invalid claims, mismatched wallet/user/provider, duplicate holds or earlier terminal money entries, and no public/NCC route.
- **Tests:** 255/255 SMM; 175/175 Marketplace; syntax scan 1,131 TS/TSX files, 0 parse errors. Pure TypeScript module typecheck passed.
- **Not verified:** full app build, MongoDB replica set integration, NCC sandbox, production settlement. All production checkout and supplier writes remain OFF.
- **Acceptance:** 29/29 have partial code; 0/29 fully accepted; 29/29 still require finishing/acceptance.

See `docs/SMM_IMPLEMENTATION_PHASE34_PROGRESS.md` and `docs/SMM_P34_STATUS_29.md`.

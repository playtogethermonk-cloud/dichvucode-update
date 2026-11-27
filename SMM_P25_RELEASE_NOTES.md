# VNHOST V4.5.4 + SMMPANEL2 P25 (development-only)

- Source baseline: P24.
- New `smm:smoke:unknown:staging`: opt-in MongoDB replica-set QA script for two-admin UNKNOWN_UPSTREAM reconciliation, idempotent reserve/approval and wallet audit. No supplier HTTP request.
- New six offline regressions about dual-admin evidence, ledger, isolation and guards.
- SMM offline 166/166, Marketplace 175/175, source syntax scan 1,116 files, all passing.
- NO MongoDB staging test executed; NO successful full project typecheck or Next.js build. No production checkout.
- Status: 29/29 feature areas have partial code, 0/29 fully accepted; 29 require completion/acceptance.
- All real `.env`, secret/key files, SQL fixture data, build caches, node_modules excluded from release.

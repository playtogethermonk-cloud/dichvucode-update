# VNHOST + SMM P21 – Release notes (đợt 4/4)

- Baseline: P20. A11 tenant domain registration + DNS TXT verify; X08 customer-approved 15-minute read-only SMM snapshot.
- Both new flags OFF by default. No live provider order, wallet settlement, impersonation or production deployment.
- 29/29 modules have at least a partial code path. 0/29 accepted as production-complete.
- P21 test results: **138/138 SMM**, **175/175 Marketplace**, static smoke PASS, **1,110 TS/TSX parsed without syntax errors**; pure TypeScript utilities pass strict tsc.
- Whole-project typecheck fails in this environment because the application dependencies are absent (`node_modules` is not installed). Next build, staging MongoDB/DNS tests remain required.
- Install local dependencies: `npm ci`; then run `npm run test:smm`, `npm run test:marketplace`, `npm run typecheck`, `npm run build`.
- Read-only preflight in isolated staging: `SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY SMM_MODE=mock SMM_CHECKOUT_ENABLED=false SMM_P21_STAGING_DB_NAME=YOUR_STAGING_DB tsx scripts/smm-p21-tenant-support-preflight.ts` (with MONGODB_URI set in a secure local environment).
- Documentation: `docs/SMM_IMPLEMENTATION_PHASE21_PROGRESS.md`, `docs/SMM_P21_STATUS_29.md`.

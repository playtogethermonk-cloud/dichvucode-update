# VNHOST V4.5.4 + SMMPANEL2 — P23 (staging wallet lifecycle audit)

**Release type:** development / staging candidate ONLY. Not approved for production.

## Changed in P23

- C05/C06: corrected the QA ledger invariant checker for all valid dispatch lifecycle stages, including `SUBMITTING` (PREPARED intent, funds reserved), `UNKNOWN_UPSTREAM` (UNKNOWN intent, funds still reserved), and `REJECTED` (released funds and matching RELEASE journal).
- C05/C06: cross-check a one-shot dispatch attempt and a pending/approved dual-admin review against the order and wallet ledger. Detect conflicting approval, impossible changes to funds, duplicate operations and any supposed supplier HTTP side effect in the QA simulator.
- Add `scripts/smm-p23-staging-ledger-preflight.ts`: an isolated **read-only** MongoDB snapshot audit of up to 100 sandbox orders at a time. It reads order, journal, dispatch intent, dual-review and the exact wallet reservation; reports categorized inconsistencies without changing data or exposing API credentials.
- New `npm run smm:audit:staging` command and 8 targeted tests (plus all existing tests).

## Staging audit instructions (requires real staging replica set)

Keep `.env` and connection credentials private. On a deliberately isolated staging database:

```bash
# Set MONGODB_URI securely in the host environment, never in source files.
export NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
export SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY SMM_AUDIT_LIMIT=100
npm run smm:audit:staging
```

Use `SMM_AUDIT_AFTER_ID=<nextCursor from previous output>` to inspect the next page. The database name must be EXACTLY the one configured in `SMM_FINANCE_STAGING_DB_NAME` and must contain a QA/staging/sandbox/test marker. The script requires `NODE_ENV=development`, `SMM_MODE=mock`, disabled checkout, a replica set and an explicit `STAGING_READ_ONLY` acknowledgement; it prints a limited summary, **never repairs transactions or changes balances**. A nonzero exit code indicates an audit failure or a ledger inconsistency.

## Validation and limits

- SMM offline logic/static tests: 154/154 passed.
- Marketplace tests: 175/175 passed; marketplace static smoke passed.
- TS/TSX parse scan: 1,112 files, 0 parse errors.
- Pure ledger audit module TypeScript compile: passed.
- No live MongoDB replica-set audit was run (no staging connection available).
- Full project typecheck / Next.js build and supplier end-to-end tests are not verified; project dependencies are unavailable in this environment.
- No live supplier `add`, `cancel`, `refill`, payment, refund, scheduling or production activation was implemented in P23.

## Overall 29-feature contract

29/29 feature groups have partial code; 0/29 have full integration/production acceptance; 29/29 still require completing and/or accepting. Do not interpret this as 100% production readiness.

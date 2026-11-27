# P41 – VNHOST V4.5.4 + SMMPANEL2: verified synthetic CI release gate

- Cumulative source update based on the user-supplied P40 ZIP. No production wallet/checkout or NCC writes enabled.
- Fixes the P40 GitHub Actions build job: use `npm ci --include=dev` even with `NODE_ENV=production`, so TypeScript/Next.js development dependencies are installed before `typecheck` and `build`.
- Adds RAM-only negative controls for the P38 wallet ledger and P39 VNHOST `LogBalance` ledger; P40 continuity negative control remains in place. Receipt is issued only if all three positive and negative checks pass.
- Upgrades synthetic CI receipt to schema v2 with exact GitHub `runAttempt` provenance, three negative-control indicators and bounded financial QA counts. Retains the P40 receipt file/artifact name for cumulative backward compatibility.
- Adds a **third GitHub Actions job** that depends on BOTH the MongoDB replica-set transaction job and the full application typecheck/build job, downloads the receipt and independently validates its structure, exact commit/run/attempt, counts, and explicit `productionValidated:false` and `supplierCallsMade:0` markers.
- Verified here: **333/333 SMM offline**, **175/175 Marketplace**, Marketplace static smoke PASS, **1,140 TS/TSX parse-check files (0 errors)**, P41 pure TypeScript helper typecheck PASS, GitHub Actions YAML with 3 jobs parses. No Docker/MongoDB, remote GitHub Actions run or NCC sandbox call performed here.
- **29/29 partial implementations; 0/29 fully QA accepted; 29/29 still require full validation.** Receipt is a synthetic QA result, NOT production certification.

See `docs/SMM_IMPLEMENTATION_PHASE41_PROGRESS.md` and `docs/SMM_PHASE41_CHANGED_FILES.md`.

# VNHOST V4.5.4 + SMMPANEL2 — P43: GitHub import and real-build preparation

Date: 2026-11-23. Source baseline: P42 API v2 readonly hardening.

## GitHub status (verified)

- Target: `https://github.com/vnhostvn-cyber/smmpanel` (private, write permission verified).
- GitHub connector created an initial README commit: `c66799743f02e84497cc16c4cb3fe2dd9c648eee`.
- **The full application source is NOT yet uploaded to GitHub.** The container cannot resolve/reach GitHub over the network, while the available connector cannot directly ingest this local ZIP tree. Do not treat the remote repository as deployment-ready.
- This package contains `scripts/push-source-to-github.sh`: a tested Git import script that clones the remote `main`, checks files, copies the source while preserving Git history, commits and pushes without force. Run it locally after extracting this archive and authenticating to GitHub.

## Changes compared with P42

1. Add zero-dependency `scripts/repo-upload-preflight.mjs` and five offline tests. Reject local environment files, credentials, symlinks, private keys/high-confidence tokens and obsolete backup files. This is not a replacement for full secret scanning.
2. Extend `.gitignore` to exclude environment credentials, build output, runtime dependencies, backup copies and local scratch work.
3. Add `scripts/push-source-to-github.sh` with no force-push; verified against a temporary local bare Git remote and confirmed that `.env.example` and both CI workflows are included, while secrets/backups are excluded.
4. In both GitHub Actions verification workflows, generate Next.js 16 route/TypeScript definitions using `npx next typegen` **before** `tsc --noEmit` on a fresh checkout. The `next-env.d.ts` generated file is intentionally gitignored.
5. In the strict verification workflow, use `npm ci --include=dev` to ensure ESLint, TypeScript and build tools are installed even if the build environment sets `NODE_ENV=production`.
6. Remove 34 inactive historical `.bak*` files from the distributable; all executable source remains.

## Actual test results in the available environment

- `npm run test:smm:offline` — **343/343 passed**.
- `npm run test:marketplace` — **175/175 passed**, static smoke passed, 1,140 TypeScript/TSX files parse with 0 syntax errors.
- `node --test tests/repo-upload-preflight.test.mjs` — **5/5 passed**.
- `node scripts/repo-upload-preflight.mjs` — passed after cleanup.
- Full source push script — passed with a disposable **local** Git repository (2,165 tracked files as of this build). This is a local simulation, **not** a GitHub push.
- Dependency consistency — all 66 direct dependencies and devDependencies present in the lockfile metadata.
- `npm run build` — **NOT VERIFIED**. `next` executable unavailable because node_modules are absent and `npm ci --offline` cannot restore the missing npm packages; the container has no outbound network to install them.
- Real MongoDB replica-set transactions and external provider flows — **NOT VERIFIED**; CI workflows are prepared to run sandbox-only tests after full source upload.

## How to complete the actual upload and CI build

Extract this P43 ZIP on a machine with Git, Node.js 22, and GitHub authentication configured:

```bash
node scripts/repo-upload-preflight.mjs
bash scripts/push-source-to-github.sh
```

Then inspect GitHub **Actions** on the `main` branch. Do not enable real SMM orders, provider settlement or production payment until the tests and manual staging checks succeed.

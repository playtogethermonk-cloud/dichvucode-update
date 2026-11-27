# VNHost V4.5.1 — JWT Security Fix based on `v451-clean-build-logs.zip`

## Findings from the uploaded GitHub logs
- Marketplace tests: **150/150 passed** before the patch.
- TypeScript: **5 errors** (2 API action path values, 3 Proxy list callback implicit-any parameters).
- ESLint: **160 errors, 2,402 warnings**. These are still outstanding pending a full lint refactor.
- Next.js 16.1.7: **compiled successfully**, but failed during page data collection for `/api/admin/media` because `src/services/auth.service.ts` checked `JWT_SECRET` as soon as the module was imported.

## Security approach — fail closed, no build-time secret bypass
- Shared `src/lib/jwt-secret.ts` validates JWT_SECRET **on every sign or verify**, rejects missing/short/whitespace-only values and the `.env.example` placeholder. No hard-coded or temporary fallback secret is created.
- `server.ts` calls the same validator **after env loading and before Next.js preparation or listening**. A misconfigured production custom server must fail to start.
- User login / 2FA / Agency API / passkeys / Socket.IO all invoke mandatory validation and pin **HS256** during verification.
- General login verification and Socket.IO now explicitly reject temporary purpose-bearing tokens, preventing a 2FA token from being used as a normal session.
- This is NOT a deletion of JWT validation: importing a module in the Next.js build does not perform authentication. The actual authentication operations and the custom server startup remain guarded.
- The five TypeScript errors shown in the provided logs were modified, but a new `tsc --noEmit` result from GitHub is needed to confirm no additional errors.

## Local verification
- `node --test tests/marketplace-*.test.mjs`: **154/154 passed** (4 new JWT security tests).
- `node scripts/marketplace-static-smoke.cjs`: **passed**.
- `node scripts/marketplace-parse-check.cjs`: **983 files, 0 syntax errors**.
- Full `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build` could not run in this workspace because project npm dependencies are not installed. **Do not treat this as a verified successful build.**

## Deployment
- Generate production JWT secret outside the repository: `openssl rand -hex 32`.
- Configure `JWT_SECRET` in the server runtime's secret manager or private environment variables. Never expose it as `NEXT_PUBLIC_*`, put it into `.github` logs, or commit a `.env` containing it.
- Running the custom server without a valid secret must fail fast. On serverless hosts, JWT operations still reject invalid secrets.
- Run GitHub `npm ci`, `npm run test:marketplace`, `npm run typecheck`, `npm run lint`, `npm run build`. ESLint still has known failures in this run; treat CI as not green until those are addressed.
- This patch does not access or modify production, DB, wallet or escrow. The existing 7-day escrow and image-only evidence policy stay unchanged.

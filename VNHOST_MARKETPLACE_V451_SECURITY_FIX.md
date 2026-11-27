# VNHost V4.5.1 JWT security correction (based on clean GitHub logs)

## Root cause
`src/services/auth.service.ts` throws on missing `JWT_SECRET` at module-import time. Next.js imports `/api/admin/media` when collecting route data during build, even though no JWT signing/verification is needed. The build failed there. **Removing the JWT check altogether is unsafe and is not the fix.**

## Security correction
- All signing and verification require a runtime secret >= 32 non-whitespace characters, and the example value is rejected.
- No production/placeholder JWT value is supplied during `next build`, and no fallback or empty value is permitted when signing/verifying.
- Custom production server validates JWT secret immediately after `.env` is loaded and before starting Next.js or Socket.IO.
- All user auth / agency API / passkey / socket JWT verification pins HS256; misconfiguration throws instead of silently returning `null` for malformed configuration.
- User login tokens refuse 2FA-purpose tokens; socket handshakes also refuse purpose-bearing temporary tokens.
- Fixes 5 TypeScript issues reported in the clean GitHub log (two `action` paths, three Proxy UI callbacks).
- The full GitHub build, lint, and typecheck still require CI confirmation. No production deployment or DB access was performed.

## Deployment
Set `JWT_SECRET` only in production runtime environment or secret manager: generate at least 32 random bytes (example: `openssl rand -hex 32`). Do not commit it to Git, logs, frontend `NEXT_PUBLIC_*` vars, or artifacts. Do not use the example `.env.example` value.

## Security regression
`node --test tests/marketplace-jwt-secret-security.test.mjs` (Node 22+).
Existing Marketplace test suite: `npm run test:marketplace`.

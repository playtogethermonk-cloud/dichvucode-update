# VNHost Agency API — implementation notes

Updated: 2026-11-13

## Delivered in this patch

### Developer REST API

- Added `hosting:read`, `hosting:write`, `vps:read`, and `vps:write` scopes to the existing API Key model and API-key management UI.
- Added REST endpoints under the existing `/api/agency/` namespace:
  - `GET /hosting/products`
  - `GET|POST /hosting/orders`
  - `GET /hosting/orders/{id}`
  - `GET /vps/products`
  - `GET /vps/products/{id}`
  - `GET /vps/os`
  - `GET|POST /vps/orders`
  - `GET /vps/orders/{id}`
- All routes use the existing `api-key` + `auth-token` verification, scope enforcement, per-key rate limiting, audit logging, and JSON response envelope.
- Create operations require `Idempotency-Key`. The service computes request fingerprints server-side, prices products server-side, and never accepts client-supplied prices.
- Order reads are limited to the owner associated with the API key. Hosting password ciphertext and VPS root credentials are not returned by these Developer endpoints.
- API scopes were added to the API key creation/editing UI and Developer API documentation catalog.

### Transaction and provisioning safety

- VPS direct-provider checkout now writes a durable `reconciliation_required` order anchor before calling the provider.
- Provider transport timeout / HTTP 5xx is treated as an ambiguous outcome: VNHost retains the debit and idempotency anchor for reconciliation rather than issuing an unsafe automatic refund and risking a duplicate VPS.
- VPS success persistence failures continue to create explicit `ProvisioningRecovery` records when a remote provider ID is known.
- Hosting and VPS idempotency fingerprints include the coupon. Hosting fingerprints also include the requested username and a one-way digest of the optional password; plaintext password is not stored in the fingerprint.
- Duplicate concurrent idempotency-key races refund the second debit and return the original order, or return `409` if the same key was concurrently used with a different payload.
- Coupon usage is committed only after the Hosting order record has been created.
- Admin service-order summary counts VPS orders in `reconciliation_required`; the recovery view now shows these unresolved VPS orders separately with an explicit instruction not to retry provisioning or refund until checked at the provider.

### Documentation

- Added `docs/agency-hosting-vps-api.md`.
- Extended the Developer API documentation catalog and intro to include Hosting and Cloud VPS.

## Preserved deliberately

- Existing Developer authentication remains API Key + 8-hour JWT. The `api-username/api-app/api-secret` triple in `cloudnest.md` is the credential for VNHost connecting to the CloudNest provider; it is not substituted for VNHost customers' Developer API credentials.
- Existing Hosting/VPS order services, pricing, wallet debit/refund routines, WHM workers, provider clients, and Liquid Glass header styling were reused rather than replaced.
- No desktop, AdminHeader, or landing-page styling changes were made in this patch; the mobile dashboard/landing Liquid Glass changes were already present in the supplied ZIP.

## Not included yet — must remain disabled/unpublished

- Renew/cancel/power-action REST endpoints. Existing customer service actions need operation-level idempotency and ambiguous provider-outcome handling before being exposed to third parties.
- Webhook subscription and delivery endpoints. A durable event outbox, HMAC signature, retries, and delivery-attempt audit need to be implemented together before publishing callbacks.
- Public multi-credential `api_username/api_app/api_secret` UI for VNHost customers. The current Developer API Key system remains the supported interface.
- Live WHM/CloudNest test and production deployment.

## Validation performed

- TypeScript transpile/parser diagnostics passed for every changed TS/TSX file.
- Full `tsc --noEmit` could not run to completion because the extracted workspace does not have complete dependencies/type definitions installed (`@types/node`, React, Mongoose, Next and others are unavailable). `npm ci` previously timed out in this environment.
- ESLint, Next production build, database-backed tests, and live provider tests have not been run.

Before production: install dependencies from the lockfile, run `npm run typecheck`, `npm run lint`, and `npm run build`; then test in staging with API scopes, owner isolation, duplicate Idempotency-Key, insufficient balance, provider timeout/5xx, WHM provisioning, and admin reconciliation.

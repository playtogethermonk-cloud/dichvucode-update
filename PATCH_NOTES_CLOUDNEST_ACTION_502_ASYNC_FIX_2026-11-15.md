# VNHost — CloudNest VPS action HTTP 502 fix

Date: 15/11/2026
Base source: `vnhost_cloudnest_start_json_fix_2026-11-15.zip`

## Problem

The customer dashboard called `hosting.action` and the tRPC procedure synchronously waited for the VPS provider. The CloudNest client may first obtain/refresh an auth token and then call `/vps/action-vps`; each outbound request can wait up to `VPS_API_TIMEOUT_MS` (maximum 180 seconds). Keeping the browser-to-Next request open for this work can exceed the site's reverse-proxy/upstream timeout and yield an HTML HTTP 502 page. A frontend HTML-to-JSON guard only improved the displayed error; it did not remove the long synchronous call.

## Implemented changes

### 1. Power commands are asynchronous jobs

`Start`, `Stop`, and `Restart` now:

1. Validate ownership, provider remote ID, subscription state and action in the existing service.
2. Require a browser-generated `requestId` for idempotency.
3. Insert/find a `VpsActionJob` in MongoDB and return an accepted operation ID immediately.
4. A background worker calls the provider separately from the web request.
5. The browser polls the authenticated operation-status query and only reports success after the worker records provider success.

The existing `cloudnest.md` request format is retained through `vpsAction`: `POST /api/agency/vps/action-vps`, action `on`/`off`/`restart`, and numeric CloudNest `vps-id` when the remote ID is numeric.

### 2. Duplicate/ambiguous outcomes are guarded

- Unique `(userId, requestKey)` ensures idempotent HTTP retries.
- Unique sparse `activeKey` ensures one unresolved power command per VPS without relying on MongoDB partial-index `$in` support; the app ensures indexes before accepting the first action.
- A worker lease heartbeat extends the lease while provider token/action calls are in progress.
- Expired worker leases become `unknown`; the system never blindly replays Start/Stop/Restart.
- `unknown` jobs retain their active lock and are retained indefinitely until an administrator reconciles them.
- Completed/definitively failed jobs are retained for 60 days via `expiresAt` TTL.
- The customer page can resume polling an active operation after a browser refresh.

### 3. Administrator reconciliation

On `/adminPanel/vps/history`, a section lists unresolved power operations. Admin must check the actual VPS state in the provider portal, add a verification note, and confirm either:

- provider applied the command; or
- provider did not apply the command.

This does not make another provider API call. It closes the job, logs the decision, and releases the per-VPS lock.

### 4. Server and API diagnostics

- Worker is started from the project's custom `server.ts` entrypoint.
- The custom server catches rejected Next request-handler promises and sends JSON 500 when headers have not been sent.
- tRPC logs `hosting.action` errors with request ID and duration; response includes `X-VNHost-Request-Id`.
- Browser HTML-response handling includes request path and request ID for log correlation.

## Files changed

- `server.ts`
- `README.md` (worker startup/deployment note)
- `src/models/vps-action-job.model.ts` (new)
- `src/services/vps-action.service.ts` (new)
- `src/lib/vps-action-worker.ts` (new)
- `src/services/customer-service-actions.service.ts`
- `src/trpc/routers/hosting.router.ts`
- `src/trpc/routers/admin-vps.router.ts`
- `src/app/api/trpc/[trpc]/route.ts`
- `src/trpc/client.tsx`
- `src/app/customer/history/vps/dashboard/[id]/VpsDetailClient.tsx`
- `src/app/adminPanel/vps/history/AdminVpsHistoryClient.tsx`

## Production deployment requirements

1. Deploy the whole ZIP/source tree, including the new model, service, worker, router and dashboard files.
2. Install exactly from lockfile: `npm ci`.
3. Run `npm run typecheck`, `npm run lint`, and `npm run build` in CI/staging.
4. Start the application using this repository's custom server command: **`npm start`** (which runs `tsx server.ts`). Do not replace it with `next start`, because the background VPS action worker is started by `server.ts`.
5. Ensure `VPS_ACTION_WORKER` is unset or set to `true`; setting it to `false` disables job processing. Optional concurrency: `VPS_ACTION_WORKER_CONCURRENCY` (default 4, capped at 12).
6. MongoDB credentials must be allowed to create indexes on the `vps_action_jobs` collection. The application ensures these indexes before enqueuing the first command.
7. After deployment, check startup logs for `VPS action worker started` and then test Start/Stop/Restart on a staging VPS.

## Validation performed in this workspace

- TypeScript/TSX transpile syntax check passed for all 11 changed files.
- Source assertions verified that power actions enqueue jobs rather than synchronously calling the provider in the tRPC request; the worker is the only path that calls provider power actions; the client polls job status; and unknown operations are visible for administrator reconciliation.
- ZIP integrity is checked after packaging.

## Not verified here

- Full `typecheck`, ESLint and production build: `node_modules` are not present in the workspace.
- Live MongoDB index creation, CloudNest calls, production reverse-proxy behavior, and production Telegram/website state: no production credentials/log access was available in this workspace. This archive is a source patch; it is not a deployment to `vnhost.vn`.

## Operational note

If the short enqueue request still returns HTTP 502 after deployment, use the request ID displayed by the browser and correlate it with the Next/custom-server logs and reverse-proxy logs. At that point, the remaining failure is likely on the web process/upstream/proxy path or database availability, rather than the duration of the CloudNest action call.

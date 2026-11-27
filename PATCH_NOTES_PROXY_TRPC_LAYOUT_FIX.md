# Patch notes — Proxy / TRPC prerender fix

## Symptom
`next build` failed while prerendering `/proxy` with:
`useTRPC() can only be used inside of a <TRPCProvider>`.

## Root cause
`src/app/proxy` is a top-level App Router segment. It does not inherit `src/app/customer/layout.tsx`, where `TRPCReactProvider`, `AuthSessionProvider`, and `SidebarProvider` are mounted. `ProxyStoreClient` calls `useTRPC()`, so the `/proxy` route needs those contexts.

## Change
Added `src/app/proxy/layout.tsx` to mount `TRPCReactProvider`, `AuthSessionProvider` (using `getSession()` like the other top-level service layouts), and `SidebarProvider`. `CustomerShell` already renders `ServiceMaintenanceGuard`, so this layout does not add a second guard.

## Validation
This patch addresses the provider-context exception visible in the supplied build log. A complete production build and TypeScript check must still be run in the deployment environment. The Mongoose duplicate-index warning is separate and is not changed by this patch.

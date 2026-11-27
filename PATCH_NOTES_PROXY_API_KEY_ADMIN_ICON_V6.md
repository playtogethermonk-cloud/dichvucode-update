# VNHOST Proxy V6 — Admin runtime, CloudNest API Key, navigation icon

## Admin pages
- The requested routes remain `/adminPanel/proxy`, `/adminPanel/proxy/orders`, and `/adminPanel/proxy/operations`, sharing `AdminProxyClient`.
- Removed the Proxy-specific nested tRPC provider. The existing `src/app/adminPanel/layout.tsx` already wraps every Admin Panel route in `AdminPanelProviders` (tRPC, React Query, authentication and AdminShell), matching other working admin pages. This avoids mounting a second QueryClient, SocketProvider, RealtimeBridge and AiChatWidget only for Proxy.
- Kept defensive array checks for order and operation results to avoid list rendering failures when `items` is missing or malformed.

## CloudNest Proxy authentication
- Removed the incorrect VPS-style `api-username` / `api-app` / `api-secret` and `/api/agency/get-token` authentication flow from Proxy.
- Proxy uses a dedicated `proxy_agency` profile with one encrypted `apiKeyEnc`. It no longer reads credentials from the VPS CloudNest profile.
- The API Key is sent in the HTTP header whose name is configured on `/adminPanel/proxy/config`. The default header name is `api-key`; admins can enter another exact header name (for example `x-api-key`) when specified by CloudNest.
- Saving the Proxy profile clears obsolete VPS-style API username, app, secret and auth-token fields from the Proxy profile. VPS profile data remains separate and unchanged.

## Documentation caveat
- The supplied `cloudnestproxy.md` specifies Proxy endpoints, request bodies, `Idempotency-Key` requirements and transaction states. It does not specify the authentication header name. The official CloudNest reseller page says the full API docs are available after login in Portal → API integration → Documentation; the exact header needs to be confirmed there before live purchasing.

## Navigation icon
- Added a custom network-route `IconProxy`; customer and admin Proxy menu items now use it instead of the VPS cloud icon.

## Validation
- Transpiled 822 TS/TSX source files (excluding declaration files): no syntax diagnostics or transpiler failures.
- ZIP integrity test passed.
- Full `next build` and semantic TypeScript checking were not run because project dependencies are not installed in the packaging environment. Production behavior has not been verified against the live CloudNest API.

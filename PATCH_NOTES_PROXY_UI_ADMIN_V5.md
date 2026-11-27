# VNHOST Proxy UI/Admin Update V5

## Customer-facing changes
- Updated the empty-catalog message on `/proxy` to: `Chưa có proxy nào được mở bán vui lòng liên hệ admin hoặc quay lại sau.`
- Updated the Proxy IPv4 description to mention payment from the VNHOST wallet balance without the extra VNHOST brand repetition.
- Removed the `Proxy đã mua` shortcut button from the `/proxy` page.
- Removed the recent-orders section and the `Mua Proxy mới` header action from `/customer/history/proxy`; the Proxy list remains the primary content.

## Admin pages
The single Proxy admin screen is split into dedicated routes:
- `/adminPanel/proxy` — CloudNest catalog synchronization and selling-price configuration.
- `/adminPanel/proxy/orders` — Proxy orders.
- `/adminPanel/proxy/operations` — operation reconciliation.
- `/adminPanel/proxy/config` — CloudNest Proxy API credentials.

Proxy credentials use a dedicated `proxy_agency` provider profile, separate from the VPS profile. API Secret is encrypted using the existing provider-config encryption mechanism. For compatibility, when no Proxy-specific profile exists, the Proxy client can continue to use the active legacy CloudNest VPS profile. Saving the dedicated Proxy config migrates the legacy Secret server-side when the Secret field is left blank.

## Other changes
- Added Proxy IPv4 to Admin > Settings > Service Maintenance.
- Added Proxy IPv4 to the public landing-page services list and home SEO description.
- Kept Auto Renew disabled by default; no Auto Renew toggle or automatic renewal feature was added.
- Includes the prior `/proxy` TRPC provider layout fix.

## Validation
- TypeScript/TSX syntax transpilation passed for all 812 files under `src`.
- A full `tsc --noEmit` and production `next build` were not run in this packaging environment because project dependencies (`node_modules`) are not installed here. Run both in the deployment environment after installing dependencies.

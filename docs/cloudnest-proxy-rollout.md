# CloudNest Proxy integration (VNHOST)

## Implemented in this change

- Dedicated CloudNest Proxy API client in `src/services/providers/proxy.client.ts`.
- Proxy catalog/order/instance persistence in `src/models/proxy.model.ts`.
- Catalog sync, quote, wallet reservation, purchase, partial settlement and reconciliation handling in `src/services/proxy-commerce.service.ts`.
- Customer tRPC endpoints: catalog/quote/purchase/list plus manual renewal, credential change, HTTP/SOCKS5 change, health check, detail refresh, customer-scoped export and unresolved-operation list.
- Admin tRPC endpoints: catalog/pricing/orders plus lifecycle-operation refresh and evidence-based reconciliation.
- Storefront `/proxy`, customer history `/customer/history/proxy`, admin page `/adminPanel/proxy`.

## CloudNest credentials

The Proxy client reuses the existing `CLOUDNEST` provider credential record (`kind: vps_agency`, `site: CLOUDNEST`) and the documented agency token exchange:

- `api-username`
- `api-app`
- `api-secret`
- `POST https://client.cloudnest.vn/api/agency/get-token`

The token is then sent as `auth-token` to `https://client.cloudnest.vn/api/v1/proxy...`.

Configure the record using the existing admin VPS provider configuration screen. Do not add credentials to source control or `.env`.

> The Proxy document defines the `/api/v1/proxy` contract; authentication is reused from the existing `cloudnest.md` / CloudNest VPS integration. Verify that the production Proxy API key is enabled for these endpoints before enabling sales.

## First-time rollout

1. Deploy the code and run the application's normal database/model initialization. MongoDB collections are created on first write.
2. Ensure the CloudNest provider config is enabled and has valid credentials.
3. Open `/adminPanel/proxy` and run **Đồng bộ catalog CloudNest**.
4. Review source prices, configure `markupPercent` and/or `markupFixedPerDayVnd`, then enable **Hiển thị bán** only for products approved for sale.
5. Sign in as a normal customer, open `/proxy`, request a quote and complete one low-value test purchase.
6. Confirm the Proxy appears at `/customer/history/proxy`, the wallet ledger has one debit, and the CloudNest order has the expected state.

## Payment safety rules

- VNHOST reserves the customer's wallet amount before submitting the provider purchase.
- The provider idempotency key is generated once and stored on the order. Provider mutations are not automatically retried without that same key.
- A `202 pending`, a timeout, an unknown response, or `409 order_already_charged` leaves the VNHOST reservation held for reconciliation. Do not submit a new purchase to resolve it.
- Documented definitive rejections release the reservation. `503 proxy_unavailable` is treated as definitive only when the provider identifies that condition / confirms refund.
- On partial delivery, VNHOST atomically settles only the proportion corresponding to the saved Proxy instances and releases the remainder.
- CloudNest's `balance_vnd` / `affordable`, source cost and VNHOST markup are never returned by customer-facing catalog or quote endpoints.
- Renew and protocol changes reserve the VNHOST customer wallet and use an idempotency key persisted before calling CloudNest. A pending/ambiguous result is never replayed.
- Each Proxy has an atomic lifecycle-operation lock to prevent parallel renew/type/credential calls from racing and charging more than once.
- A stale `processing` operation is moved to reconciliation after 10 minutes. Admin completion reconciliation fetches the latest CloudNest detail and verifies the requested state before settling the customer wallet. It can also recover a wallet-reservation status update interrupted by a server crash by checking the atomic wallet ledger before charging or releasing anything.
- CloudNest applies its documented 10-second same-Proxy check cache; VNHOST additionally rate-limits checks to 20 calls/minute per application process, in addition to customer-level tRPC limits.
- Protocol-change pricing is configured independently from rental markup via `typeChangeSellFeeVnd` in the admin catalog. The provider's `type_change_fee_vnd` is treated as source cost; the charged retail amount is `max(typeChangeFeeVnd, typeChangeSellFeeVnd)`. Admin writes are floored at the latest synced source cost, and the customer mutation includes the quoted amount so a price change between quote and confirmation is rejected instead of silently charging a different amount.
- Proxy passwords are encrypted at rest and are only revealed to the owning customer through their authenticated history endpoint. They are not written to logs or provider response summaries.

## Current scope and limitations

- Purchase, quote, catalog sync, customer Proxy list, credentials display/copy, admin catalog pricing and order monitoring are implemented.
- Customer lifecycle actions: manual renew, credential change, HTTP/SOCKS5 change, health-check, detail refresh and export. Export is generated from VNHOST records filtered by the authenticated customer; CloudNest's provider export endpoint is account-wide and is not exposed.
- Admin can reconcile pending lifecycle operations with evidence. Failure reconciliation releases only a still-reserved amount; completion reconciliation requires fresh CloudNest detail to reflect the requested change before settling the customer wallet.
- Auto Renew is deliberately not implemented or exposed in VNHOST. The CloudNest purchase contract response documents `auto_renew: false` by default; VNHOST explicitly persists `autoRenew: false` for each new instance, does not sync/modify this setting, and does not provide a UI/router method to turn it on. Customer UI shows it as off by default.
- REST API endpoints for VNHOST resellers are not included in this first implementation; customer/admin operations are exposed through the project's authenticated tRPC routers.
- A live CloudNest API test and full Next.js build were not possible in the authoring environment without installed dependencies and a production CloudNest credential. Run `npm ci`, `npm run typecheck`, and `npm run build` in the project environment before production rollout.

## Protocol-change sale price

In `/adminPanel/proxy`, each catalog product has a separate **Giá bán đổi HTTP/SOCKS5 (đ/lần)** field. For example, when CloudNest returns `type_change_fee_vnd = 600`, VNHOST can set the sale price to `1,000`; the customer quote and wallet reservation will use `1,000`. A configured value below the current provider fee is never accepted as a saved price, and the runtime quote also uses `max(provider fee, configured sale price)` as a second protection against provider price increases after the last catalog sync. This field is independent of the per-day rental markup.

# Patch notes — Proxy HTTP/SOCKS5 change retail price

## Summary

Added a dedicated VNHOST retail price for changing a Proxy between HTTP and SOCKS5. This price is independent from the product's per-day rental markup.

## Pricing fields

- `typeChangeFeeVnd`: latest provider source cost synchronized from CloudNest `type_change_fee_vnd`.
- `typeChangeSellFeeVnd`: admin-configured VNHOST retail price for one protocol change.

The customer charge is always:

```ts
Math.max(typeChangeFeeVnd, typeChangeSellFeeVnd)
```

Example: if CloudNest currently charges 600 VND, setting VNHOST's protocol-change sale price to 1,000 VND charges the customer 1,000 VND. The expected gross margin is 400 VND before other business costs.

## Protection against selling below cost

1. The Admin UI displays provider cost, configured selling price, effective selling price and gross margin.
2. The Admin UI requires the entered amount to be at least the latest synchronized CloudNest fee.
3. The admin pricing service floors the persisted value at the latest synchronized provider fee; direct API calls cannot persist a lower value.
4. The customer quote and paid operation independently apply the `max(provider cost, configured retail price)` floor. If CloudNest's fee increases after the last sync, the quote still will not be below the latest fee stored in VNHOST.
5. The customer sends the quoted amount when confirming the protocol change. The backend recomputes the quote and rejects the operation with `CONFLICT` if the price changed in between, preventing an unexpected higher charge.

## Deployment

No manual MongoDB migration is required. The model adds `typeChangeSellFeeVnd` with a default of `0`; legacy records without the field are safely treated as having no explicit retail price, so the effective customer charge falls back to the synchronized CloudNest source fee. Open `/adminPanel/proxy`, review each product's cost and sale price, set the desired retail price, and save.

## Validation

- TypeScript/TSX transpile parse passed for all seven changed source files.
- A full `npm run typecheck` / Next.js build could not be completed in this environment because project dependencies are not installed (`node_modules` is absent).
- No live CloudNest transaction was performed.

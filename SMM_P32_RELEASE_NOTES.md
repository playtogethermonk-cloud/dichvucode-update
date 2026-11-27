# P32 – UNKNOWN two-admin settlement evidence fence

- Base: P31. Limits changes to the staging-only UNKNOWN dual-review path and pure test utilities.
- Validates durable worker outcome, exact order/wallet/provider ownership, and absence of any terminal journal before the first financial settlement.
- Repeated approval requires exactly one matching CAPTURE or RELEASE journal; no duplicate wallet changes.
- **Default-off, no live NCC HTTP, no production checkout.** Staging MongoDB and full application build remain unverified.
- 231/231 SMM offline tests, 175/175 Marketplace tests, TypeScript syntax check and pure module tsc pass.
- See `docs/SMM_IMPLEMENTATION_PHASE32_PROGRESS.md` and `docs/SMM_P32_STATUS_29.md`.

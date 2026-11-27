# VNHOST V4.5.4 + SMMPANEL2 — P22 (catalog synchronization safety)

**Release type:** development / staging candidate only. **NOT approved for production.**

## Implemented in P22

- C02: read-only **preview** of a provider's incoming service catalog, showing new/unchanged/missing service counts and a capped sample of missing upstream IDs.
- C02: fail-closed protection: reject an empty, duplicate or oversized catalog; reject a snapshot that would disable **more than 10%** of the currently available service IDs.
- C02: repeat catalog comparison on the server immediately before writing; a stale frontend preview never overrides the server guard.
- C02: only retire old services after successful bulk updates; newly imported services stay `visible=false`, while manually approved visibility is preserved.
- C02: a unique sync lease token, 15-minute lease, and ownership checks prevent an expired sync from unlocking a newer sync and reduce stale-retirement races.
- P0: add `npm run test:smm:offline` for Node.js 22.16+; this test-only loader resolves extensionless imports inside pure TypeScript modules and does not affect production Next.js runtime.

**Limitations:** MongoDB writes during a catalog sync are not yet one atomic transaction; a provider outage/partial bulk failure may leave some already-updated rows, but will not run stale-service retirement. A >10% legitimate supplier catalog removal must be handled through a separately reviewed maintenance process (not provided in P22).

## Validation

- SMM: **146/146 tests pass**, using `npm run test:smm:offline`.
- Marketplace: **175/175 tests pass**; static smoke passes.
- TypeScript/TSX syntax scan: **1,111 files, 0 parse errors**.
- Pure P22 guard TypeScript: `tsc --noEmit` passes.
- Full project typecheck/build, MongoDB replica set, live NCC and financial E2E tests **not completed**; required dependencies are unavailable in this environment.

## Features and release status

- **29/29 selected features have partial source implementation.**
- **0/29 features have completed integration and production acceptance tests.**
- **29/29 features still require completion/acceptance.**
- No live purchase, refund, cancel or refill requests were enabled by this release.
- This archive omits runtime `.env` files and private-key artifacts. Configure your own `.env` from `.env.example` in a secure deployment environment.

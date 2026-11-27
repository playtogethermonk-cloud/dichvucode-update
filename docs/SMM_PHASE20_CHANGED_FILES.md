# File thay đổi giai đoạn P20 (so với ZIP P19)

**18 file mới, 23 file đã sửa**, không xóa file nguồn P19. Bản mã nguồn gốc không bị thay đổi.

## File mới
- `scripts/smm-p20-security-analytics-preflight.ts`
- `src/app/adminPanel/smm/attribution/page.tsx`
- `src/app/adminPanel/smm/menu/page.tsx`
- `src/app/smm/sessions/page.tsx`
- `src/components/smm/SmmNavigation.tsx`
- `src/components/smm/SmmUtmConsent.tsx`
- `src/lib/smm/menu.ts`
- `src/lib/smm/session-control.ts`
- `src/lib/smm/utm.ts`
- `src/models/auth-browser-session.model.ts`
- `src/models/smm-menu-config.model.ts`
- `src/models/smm-utm-daily.model.ts`
- `src/services/smm/menu.service.ts`
- `src/services/smm/session-control.service.ts`
- `src/services/smm/utm.service.ts`
- `tests/smm-p20-menu.test.mjs`
- `tests/smm-p20-session.test.mjs`
- `tests/smm-p20-utm.test.mjs`

## File chỉnh sửa
- `.env.example`
- `src/app/adminPanel/smm/page.tsx`
- `src/app/api/admin/media/route.ts`
- `src/app/api/admin/upload-source/route.ts`
- `src/app/api/admin/upload/route.ts`
- `src/app/api/admin/vps-os-image/route.ts`
- `src/app/api/admin/vps-os/route.ts`
- `src/app/api/auth/oauth/callback/[provider]/route.ts`
- `src/app/api/community/upload/route.ts`
- `src/app/api/marketplace/store-media/route.ts`
- `src/app/api/system-status/route.ts`
- `src/app/authentication/layout.tsx`
- `src/app/reffer/route.ts`
- `src/app/smm/layout.tsx`
- `src/app/smm/page.tsx`
- `src/lib/session.ts`
- `src/services/auth.service.ts`
- `src/socket/io.ts`
- `src/trpc/init.ts`
- `src/trpc/routers/admin-smm.router.ts`
- `src/trpc/routers/auth.router.ts`
- `src/trpc/routers/passkey.router.ts`
- `src/trpc/routers/smm.router.ts`

Bản vá mã P19→P20: `docs/SMM_PHASE20_DELTA_SOURCE_CHANGES.patch`.

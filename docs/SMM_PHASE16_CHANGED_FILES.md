# Thay đổi mã P15 → P16

## File thêm

- `src/lib/smm/notifications.ts`
- `src/models/smm-notification-preference.model.ts`
- `src/models/smm-notification-outbox.model.ts`
- `src/services/smm/notification.service.ts`
- `src/app/smm/notifications/page.tsx`
- `src/app/adminPanel/smm/notifications/page.tsx`
- `scripts/smm-notification-preflight.ts`
- `tests/smm-notification-outbox.test.mjs`

## File sửa

- `.env.example`
- `src/trpc/routers/smm.router.ts`
- `src/trpc/routers/admin-smm.router.ts`
- `src/app/smm/page.tsx`
- `src/app/adminPanel/smm/page.tsx`

## Không thay đổi

- Các router thanh toán/đặt hàng VNHOST cũ.
- Các service QA tài chính P11–P15 và source SMMPANEL2 PHP.
- Không thêm HTTP route/cron gửi thông báo hay gọi NCC.

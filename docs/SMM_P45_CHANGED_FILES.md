# P45 – thay đổi so với gói P44

- `src/lib/smm/live-dispatch.ts` (mới): các chốt live, idempotency, kiểm soát kết quả NCC, cron bearer.
- `src/models/smm-live-dispatch.model.ts` (mới): outbox production unique theo đơn.
- `src/services/smm/live-provider-write.ts` (mới): HTTPS POST NCC, action add/cancel/refill.
- `src/services/smm/live-checkout.service.ts` (mới): MongoDB atomic reserve/capture, one-shot worker.
- `src/trpc/routers/smm-live.router.ts` (mới): API tRPC user live riêng.
- `src/trpc/routers/_app.ts`: đăng ký `smmLive`.
- `src/app/api/internal/smm/live-dispatch/route.ts` (mới): cron POST Bearer secret.
- `src/app/smm/page.tsx`: form đặt đơn live và trạng thái giữ tiền.
- `scripts/smm-p45-create-live-indexes.ts` (mới): migration unique index có ACK/backup.
- `scripts/push-source-to-github.sh`: loại bỏ .env trước preflight/GitHub push.
- `package.json`: bổ sung lệnh migration.
- `tests/smm-p45-live-dispatch.test.mjs` (mới), `tests/smm-coupon-scope.test.mjs`: hồi quy mới.
- `.env` (mới, chỉ trong ZIP), `README.md`, `SMM_P45_RELEASE_NOTES.md`, `docs/SMM_P45_LIVE_ROLLOUT.md`, `docs/SMM_P45_STATUS_29.md` (hướng dẫn/trạng thái).

Bản vá Git hợp nhất để đưa lên repository được phát hành riêng: `VNHOST_P45_1_SOURCE_CHANGES.patch`.

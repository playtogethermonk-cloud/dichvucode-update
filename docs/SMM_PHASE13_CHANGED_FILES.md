# Thay đổi mã giai đoạn P13 (so với P12)

1. `.env.example` — thêm hai cờ / secret mẫu mặc định tắt.
2. `scripts/smm-observation-preflight.ts` — kiểm tra index scheduler staging.
3. `src/app/adminPanel/smm/reconciliation/page.tsx` — trạng thái worker và lịch đọc.
4. `src/app/api/internal/smm/poll-status/route.ts` — endpoint Bearer secret, không đăng ký lịch mặc định (NEW).
5. `src/lib/smm/status-scheduler.ts` — cổng an toàn và các quy tắc lịch/retry (NEW).
6. `src/models/smm-order.model.ts` — thuộc tính lịch đọc, pause, failure, index.
7. `src/services/smm/reconciliation.service.ts` — đồng bộ lịch quan sát, giữ pause khi manual poll.
8. `src/services/smm/status-scheduler.service.ts` — worker chỉ đọc, tối đa 5 đơn, lease và backoff (NEW).
9. `src/trpc/routers/admin-smm.router.ts` — hiển thị flag scheduler trên admin.
10. `tests/smm-status-scheduler.test.mjs` — 5 kiểm thử mới (NEW).

Không có thay đổi nào trong mã ví/tài chính VNHOST; không tạo ZIP.

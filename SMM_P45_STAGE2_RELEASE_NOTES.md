# VNHOST V4.5.4 + SMMPANEL2 — P45 bước 2 (Live STATUS + exception visibility)

**Mã đang phát triển — KHÔNG phải chứng nhận production-ready.** Bản P45.2 tiếp tục từ P45.1, không thay thế các yêu cầu kiểm toán 29/29 chức năng.

## Đã thay đổi

- `src/lib/smm/live-status.ts`: gate status dành riêng cho live checkout (khác observer cũ phải tắt checkout), bearer secret độc lập, lịch đọc/backoff và phân loại trạng thái.
- `src/services/smm/live-status.service.ts`: status-only worker tối đa 5 đơn/lần, có lease, chọn đơn đã capture + outbox SETTLED có ID NCC, ghi bằng chứng đã lọc (unique index), backoff lỗi và đưa terminal/UNKNOWN vào danh sách review. **Không ghi User.money, User.reservedMoney, LogBalance, SmmWalletOperation hay trạng thái canonical của đơn.** Danh sách ngoại lệ CLAIMED/UNKNOWN/UPSTREAM_ACCEPTED cho admin.
- `src/app/api/internal/smm/live-status/route.ts`: chỉ POST với Bearer secret riêng, trả thống kê không kèm PII hoặc secret.
- `src/trpc/routers/admin-smm.router.ts` + `src/app/adminPanel/smm/reconciliation/page.tsx`: read-only live observation, RBAC orders.review, hiển thị ngoại lệ NCC. Observer cũ chỉ chạy khi checkout=false như trước.
- `src/services/smm/live-checkout.service.ts` + `src/app/smm/page.tsx`: khách hàng xem 30 đơn mới nhất và trạng thái NCC; không can thiệp tiền.
- `scripts/smm-p45-create-live-indexes.ts`: tạo index `{orderId:1,observationHash:1}` unique cho lịch sử NCC cùng index outbox trên MongoDB replica set, yêu cầu backup + ACK; có thể chạy lặp (không drop dữ liệu/index).
- `.env` (chỉ trong ZIP) + `.env.example`: thêm SMM_LIVE_STATUS_POLL_ENABLED và SMM_LIVE_STATUS_WORKER_SECRET riêng.
- `tests/smm-p45-live-status.test.mjs`: 7 kiểm thử thuần + kiểm soát tĩnh, gồm cờ bật với checkout live, bearer, terminal REVIEW, backoff, read-only, schema/index.

## Kết quả thực tế tại môi trường soạn mã

- `npm run test:smm:offline`: **359/359 PASS**.
- `npm run test:marketplace`: **175/175 PASS**, static smoke PASS.
- `node scripts/marketplace-parse-check.cjs`: **1.150 file TS/TSX, 0 lỗi cú pháp**.
- Full TypeScript typecheck, npm install và Next.js production build: **CHƯA THỰC HIỆN CHO BẢN NÀY** vì môi trường không có npm dependencies và chưa có P45 source lên nhánh main GitHub.
- NCC thật, transaction tiền thật, rollback, refund, hậu mãi và nghiệm thu 29 chức năng: **CHƯA THỰC HIỆN**.

## Cấu hình và vận hành

1. Lưu bản backup MongoDB, dùng script `smm:live:prepare-indexes` sau ACK trên replica set thật.
2. Chỉ lưu khóa thật trong secret manager/máy triển khai, không upload `.env` lên GitHub. ZIP có `.env` với placeholder trống, không chứa tài khoản thật.
3. Thiết lập scheduler ngoài ứng dụng gọi POST `/api/internal/smm/live-dispatch` (gửi lệnh tạo đơn) và POST `/api/internal/smm/live-status` (chỉ đọc trạng thái), dùng hai secret khác nhau.
4. Bắt buộc chạy `npm ci --include=dev`, offline tests, `npx next typegen`, `npm run typecheck`, `npm run lint`, `npm run build` trên GitHub CI với mã P45.2 sau khi upload.
5. Chưa được nhận tiền production nếu chưa thử toàn bộ lỗi khi mất kết nối NCC, idempotency, bản ghi sống, 2 worker cạnh tranh và thao tác release/refund của admin.

## Trạng thái nghiệm thu

29 chức năng đã có mã ở nhiều mức độ; 0/29 đã được nghiệm thu end-to-end production. P45.2 hoàn thiện thêm đường đọc trạng thái live, nhưng không phải full production release.

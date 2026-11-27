# VNHOST V4.5.4 + SMMPANEL2 — P45 bước 5: hậu mãi CANCEL/REFILL LIVE có outbox

**Bản source triển khai, chưa chứng nhận production.** Lũy kế toàn bộ P44 + P45.1/2/3/4, có `.env` mới đặt cờ live theo yêu cầu người dùng nhưng không có credentials thật. Chưa bật NCC hoặc sử dụng tiền thật trong môi trường thực tế.

## Thay đổi thực hiện

1. `src/lib/smm/live-aftercare.ts`: parser phản hồi NCC `cancel`/`refill` thận trọng (chỉ ACK số dương rõ ràng), fingerprint bất biến gắn request/order/user/provider/kind/orderNCC; fail-closed khi cấu hình live chưa đủ.
2. `src/models/smm-live-aftercare-dispatch.model.ts`: outbox một lần với trạng thái `PENDING → CLAIMED → ACKNOWLEDGED/UNKNOWN`; unique `requestId`, unique `(orderId,kind)`; không reset CLAIMED để gửi lại.
3. `src/services/smm/aftercare.service.ts`: Admin APPROVED bắt buộc quyền `aftercare.review`, đơn live SETTLED và khả dụng; trong một MongoDB transaction, ghi quyết định và outbox NCC duy nhất. DECLINED chỉ ghi nội bộ.
4. `src/services/smm/live-aftercare.service.ts` và `src/app/api/internal/smm/live-aftercare/route.ts`: worker POST bảo vệ bằng Bearer secret, tối đa một phiếu/lượt, không tự replay UNKNOWN/CLAIMED, không tự đổi ví hoặc trạng thái đơn; trả trạng thái và phiếu NCC cho admin.
5. `src/trpc/routers/admin-smm.router.ts`, `src/app/adminPanel/smm/aftercare/page.tsx`: admin xem trạng thái outbox và nút chấp thuận sẽ tạo phiếu gửi NCC, không diễn giải ACK là đã hoàn tiền.
6. `scripts/smm-p45-create-live-indexes.ts`: migration two unique indexes, chỉ chạy khi backup/ACK trên replica set.
7. `scripts/smm-p45-live-aftercare-ci.ts`, `.github/workflows/smm-p37-ephemeral-replica-set.yml`: bài MongoDB transaction CI tách biệt chỉ chạy localhost+DB và ACK cố định, không gọi NCC/không dùng tiền thật.
8. `.env` + `.env.example`: thêm `SMM_LIVE_AFTERCARE_ENABLED` (`true` trong ZIP production / `false` trong ví dụ), và đặt `SMM_AFTERCARE_REQUESTS_ENABLED=true` trong `.env` để mở quy trình theo gói. Credentials vẫn để trống.
9. `tests/smm-p45-live-aftercare.test.mjs`, `tests/smm-aftercare.test.mjs`: bảo vệ parser, fingerprint, auth/flag, outbox và không hoàn tiền tự động.

## Kết quả kiểm thử có bằng chứng tại môi trường soạn mã

- `npm run test:smm:offline`: **384/384 PASS**.
- `npm run test:marketplace`: **175/175 PASS**.
- `node scripts/marketplace-parse-check.cjs`: **1.161 TypeScript/TSX file, 0 lỗi parse**. Đây không phải typecheck đầy đủ.
- MongoDB replica set thực, typecheck có deps, Next.js build P45.5 và NCC HTTP thật: **CHƯA chạy/CHƯA xác nhận** (container không có MongoDB/docker và node_modules; bản P45 vẫn chưa được nhập vào repo). Script CI mới sẽ kiểm tra DB khi source được nhập lên GitHub.

## Ràng buộc cần nghiệm thu

- NCC có thể trả `cancel:1` hoặc `refill:<id>`; từng NCC cần kiểm chứng schema phản hồi và chính sách hủy/hoàn riêng, không coi ACK là hủy thành công.
- Tối đa một CANCEL và một REFILL mỗi đơn; xử lý refill nhiều lần và NCC API có phản hồi khác phải được xây dựng riêng sau khi kiểm chứng.
- Không tự gửi lại khi mất mạng sau CLAIMED. Người vận hành phải điều tra NCC; không tự động sửa số dư khách hàng.
- Yêu cầu sử dụng MongoDB replica set và index đã migration, backup/restore, kiểm toán mọi ví VNHOST khác, CI build PASS và smoke với NCC sandbox/thực trước triển khai.
- Các tính năng khác trong 29 hạng mục **chưa nghiệm thu production**; tiến độ xác nhận vẫn **0/29**.

Xem `docs/SMM_P45_LIVE_ROLLOUT.md` để biết chi tiết vận hành và giới hạn.

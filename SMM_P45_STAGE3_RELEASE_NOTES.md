# VNHOST V4.5.4 + SMMPANEL2 — P45 bước 3: giải quyết UNKNOWN production, hai admin

**Không chứng nhận 29 chức năng production-ready.** Đây là bản mã nguồn lũy kế sau P45 bước 2, vẫn cần GitHub Actions build, kiểm thử MongoDB/NCC thực và kiểm toán toàn bộ luồng ghi ví VNHOST.

## Thay đổi P45.3

- `src/lib/smm/live-review.ts`: kiểm tra quyết định có bằng chứng, mã đơn NCC thật, ràng buộc dấu worker, chống duyệt CLAIMED mới (<15 phút), khác admin, khác bằng chứng và nhật ký tiền sai.
- `src/models/smm-live-review.model.ts`: một hồ sơ duy nhất mỗi đơn, bằng chứng và người đề xuất bất biến; `PENDING` → `APPROVED`, người duyệt là admin thứ hai.
- `src/services/smm/live-review.service.ts`: giao dịch MongoDB replica set với snapshot/majority, kiểm tra hai admin VNHOST + RBAC `orders.review` cả bên ngoài và trong transaction, kiểm tra danh tính đơn/worker, toàn bộ journal RESERVE, khoản giữ ví, bằng chứng NCC trùng khớp. **Không gửi lại lệnh add.**
  - `NO_UPSTREAM_ORDER`: CHỈ khi NCC thực sự xác nhận không tạo đơn và hai admin đã độc lập kiểm chứng: hạ `reservedMoney`, đánh dấu reservation `released`, ghi một `RELEASE`, trạng thái đơn `REJECTED` và worker `RESOLVED_NO_ORDER` **trong cùng transaction**. `User.money` không thay đổi, không ghi LogBalance giả vì đây là giải phóng giữ tiền, không phải hoàn tiền sau CAPTURE.
  - `PROVIDER_ACCEPTED`: lưu mã đơn NCC vào order/dispatch trong transaction, chuyển intent sang `UPSTREAM_ACCEPTED`. Worker P45.1 dùng lại `settleAcceptedLiveDispatch` chỉ làm CAPTURE nội bộ; **không gửi `add` lần nữa**.
- `src/trpc/routers/admin-smm.router.ts` và `/adminPanel/smm/reconciliation`: các thủ tục `proposeLiveUnknown`, `approveLiveUnknown`, `livePendingReviews` và UI đối soát với kiểm soát quyền server-side.
- `src/services/smm/live-checkout.service.ts`: chốt cạnh tranh: phản hồi UNKNOWN đến trễ không được ghi đè mã NCC/trạng thái đã được hai admin phê duyệt.
- `scripts/smm-p45-create-live-indexes.ts`: thêm unique index `smm_live_reviews(orderId)` và kiểm tra `smm_orders(providerId, upstreamOrderId)` unique partial, chống dùng cùng mã NCC cho hai đơn.
- `.env` và `.env.example`: `SMM_LIVE_UNKNOWN_REVIEW_ENABLED` (đã có cấu hình production trong ZIP; cờ này **không thay thế** kiểm chứng NCC và index).
- `tests/smm-p45-live-unknown-review.test.mjs`: 8 nhóm kiểm thử thuần/static chống trùng, sai ID, giả chứng cứ, cùng admin, CLAIMED mới, sổ tiền lệch và cạnh tranh worker.

## Kiểm chứng tại môi trường hiện tại

- `npm run test:smm:offline`: **367/367 PASS**.
- `npm run test:marketplace`: **175/175 PASS**, static smoke PASS.
- `scripts/marketplace-parse-check.cjs`: **1.153 file nguồn TS/TSX**, không lỗi parse.
- Repo preflight sau khi loại `.env`: PASS.
- **Chưa chạy** `npm ci`, TypeScript semantic typecheck, full Next.js production build hoặc transaction replica set/NCC thật cho bản P45.3 vì chưa có npm dependencies và chưa nhập mã P45 lên GitHub.

## Cảnh báo và giới hạn quan trọng

1. **Không có cơ chế kỹ thuật để tự xác minh NCC không tạo đơn** từ timeout hoặc thiếu kết quả tra cứu. Hai admin phải lưu hồ sơ bằng chứng độc lập có thể kiểm chứng, không được dùng phỏng đoán.
2. P45.3 giải phóng **RESERVE** trước khi CAPTURE. **Không phải REFUND** số tiền đã CAPTURE; chưa có luồng refund live đầy đủ cho đơn CANCELED/PARTIAL/FAILED.
3. P45 vẫn cần kiểm tra các đường trừ tiền VNHOST khác có trừ đúng `reservedMoney` hay không; nếu không có thể dẫn tới overspend ví dùng chung.
4. Phải kiểm thử `withTransaction` thật trên replica set, hai admin đua nhau duyệt, admin tự duyệt, rollback khi lỗi, order NCC trùng, crash và tiếp tục quyết toán không tái gửi NCC.
5. Không đưa `.env` chứa secrets thật lên GitHub. Bản ZIP có `.env` điền sẵn cờ nhưng các secret/URI vẫn là placeholder và không hoạt động cho đến khi cấu hình.
6. **29/29 tính năng có code ở các mức độ; 0/29 được nghiệm thu đầy đủ production.** Không dùng như bản chứng nhận triển khai thật.

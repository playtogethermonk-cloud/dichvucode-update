# VNHOST V4.5.4 + SMMPANEL2 — P45 bước 9 (2026-11-24)

## Thay đổi thực tế

1. **Ghi kết quả NCC trong transaction MongoDB:** `persistLiveSmmSupplierOutcome` cập nhật `smm_live_dispatches` và `smm_orders` cùng một `session.withTransaction`, ghi `UNKNOWN`/`UNKNOWN_UPSTREAM` hoặc `UPSTREAM_ACCEPTED`/mã NCC theo một giao dịch duy nhất. Không đưa HTTP NCC vào transaction.
2. **Không ghi đè phê duyệt thủ công:** cả phiếu và đơn phải còn đúng `CLAIMED`/`SUBMITTING`, cùng `claimToken`, chưa có mã NCC trước khi commit. Quyết định của hai admin được bảo vệ trước phản hồi muộn.
3. **Chống NCC trả mã đơn trùng:** unique index `(providerId, upstreamOrderId)` hiện có từ P45.7 làm toàn bộ transaction rollback khi phát hiện trùng; phiếu vẫn ở `CLAIMED` để admin đối soát, không gửi `add` lần nữa.
4. **Kiểm thử:** bổ sung 3 test offline về transaction và mở rộng fixture MongoDB replica set (`scripts/smm-p45-wallet-interop-ci.ts`) cho accepted, unknown, replay muộn và ID NCC trùng, không gọi mạng NCC.
5. **Đồng bộ tài liệu:** ghi rõ P45.9 là **cập nhật mã nguồn**, không phải nghiệm thu 29/29 production.

## Kết quả tại lúc đóng gói

- `npm run test:smm:offline`: **404/404 PASS**.
- `npm run test:marketplace`: **175/175 PASS**, static smoke đạt.
- `node scripts/marketplace-parse-check.cjs`: **1.164 TypeScript/TSX, 0 lỗi cú pháp**.
- Preflight source **không có `.env`**: quét file cấm, symlink, mẫu token bằng `scripts/repo-upload-preflight.mjs`. `.env` placeholder sẽ chỉ kèm trong ZIP và không được commit.
- GitHub Actions [security compatibility run 45341850204](https://github.com/vnhostvn-cyber/smmpanel/actions/runs/45341850204) **SUCCESS cho P44** trên các phiên bản npm mới hơn, không phải build của chính P45.9.
- **Chưa chạy TypeScript typecheck/Next.js build của P45.9, chưa chạy fixture MongoDB P45.9 trên CI, chưa có credential NCC để test giao dịch tiền thật.** Các cổng này bắt buộc trước production.

## Chặn rủi ro tài chính

- Một request `add` đã chạm NCC không bao giờ tự gửi lại vì timeout/crash.
- Nếu transaction lưu phản hồi thất bại, phiếu `CLAIMED` phải giữ nguyên và admin đối soát bằng bằng chứng NCC; không hoàn tiền theo suy đoán.
- Không tự động xóa khóa/giải phóng tiền; không tự chuyển đơn về `PENDING`.
- `SMM_MODE=live` và các cờ live trong `.env` **không có nghĩa hoạt động được ngay**. Cần điền hostname NCC, API key NCC được mã hóa qua hệ thống provider, MongoDB, secret và chạy migration theo tài liệu, sau đó nghiệm thu.

## Việc bắt buộc trước nghiệm thu 29 chức năng

1. Nhập **ZIP P45.9** vào GitHub bằng workflow đã khóa checksum; `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, SMM+Marketplace tests.
2. MongoDB replica set isolated CI `smm:ci:wallet-interop`, `smm:ci:live-aftercare`, kiểm chứng xác nhận cả hai collection sau commit và rollback.
3. Kiểm thử NCC thật với giới hạn nhỏ và sự đồng ý của chủ hệ thống (add/status/cancel/refill, timeout/duplicate ID); đối chiếu ví, LogBalance, nạp/trừ/hoàn thực tế.
4. Rà soát toàn bộ 29 chức năng (C01–C10, A01–A12, X02–X08) và bảo mật, migrations, backup/rollback trước khi nghiệm thu từng mục.

**Tiến độ nghiệm thu: 0/29 production accepted.**

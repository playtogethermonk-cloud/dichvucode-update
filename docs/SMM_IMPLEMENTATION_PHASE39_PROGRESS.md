# P39 – Đối soát `LogBalance` VNHOST sau thử nghiệm MongoDB CI

**Nguồn kế thừa:** `VNHOST_V454_SMM_P38_FULL_CI_LEDGER_AUDIT_LATEST_SAFE_SOURCE.zip` (2.190 file). Những file ngoài thay đổi P39 được giữ nguyên.

## Phát hiện và cách xử lý

Bước cuối P38 đối chiếu `SmmWalletOperation`, `SmmOrder`, `SmmDispatchAttempt`, `SmmDispatchReview`, ví và reservation. Nhưng chưa đối chiếu với **`LogBalance` sẵn có của VNHOST**, nơi lưu lịch sử tăng/giảm số dư mà các chức năng khác có thể cần đọc. Như vậy một đơn SMM có `CAPTURE`/`REFUND` đúng nhưng bị thiếu, trùng hoặc sai lịch sử VNHOST vẫn có thể khiến CI báo PASS.

P39 bổ sung một audit **thuần và độc lập** `src/lib/smm/ephemeral-ci-balance-log-audit.ts`:

- Đọc toàn bộ `LogBalance` của database CI synthetic và chỉ chấp nhận các log `SMM QA CAPTURE`, `SMM QA DUAL-REVIEW CAPTURE`, `SMM QA REFUND` ứng với ID đơn hợp lệ.
- Yêu cầu **một log âm** cho mỗi `CAPTURE` đã được áp dụng; **một log dương** cho mỗi `REFUND` đã áp dụng; không có log tiền cho `RESERVE` hoặc `RELEASE`.
- Đối chiếu chủ tài khoản, ID đơn, loại bút toán, số tiền và phương trình `moneyBefore + moneyChange = moneyAfter`; kiểm tra tổng `moneyChange` so với biến động ví.
- Dừng CI nếu thiếu/trùng log, có log mồ côi/sai chủ hoặc khác biệt về tiền; không tự ghi đè hay tự sửa dữ liệu.
- Chỉ trong CI synthetic, script P37/P38 tạo các index khai báo trong model `LogBalance` trước khi chạy giao dịch, ngăn việc collection chỉ được tạo lần đầu giữa transaction.
- Workflow CI bổ sung giám sát thay đổi `user.model.ts` và `log.model.ts`.

## Kết quả kiểm chứng tại môi trường này

| Kiểm tra | Kết quả |
|---|---|
| `npm run test:smm:offline` | **309/309 đạt**, thêm 12 ca mới P39 |
| `node --test tests/marketplace-*.test.mjs` | **175/175 đạt** |
| `node scripts/marketplace-static-smoke.cjs` | Đạt |
| `node scripts/marketplace-parse-check.cjs` | **1.138 file TS/TSX, 0 lỗi cú pháp** |
| `tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck src/lib/smm/ephemeral-ci-balance-log-audit.ts` | Đạt |
| Cấu hình YAML workflow | Cần kiểm tra cú pháp trong gói P39; không tương đương chạy workflow |
| Docker/MongoDB replica set trên môi trường hiện tại | **Không có; chưa chạy** |
| `npm ci`, build/typecheck toàn ứng dụng | **Chưa đạt nghiệm thu**, thiếu dependencies |
| GitHub Actions CI MongoDB thật | **Chưa có log PASS** |
| NCC sandbox/production | **Không gọi** |

## Cách nghiệm thu tiếp

1. Đưa ZIP P39 lên một repository riêng không có secrets production. Khởi chạy workflow `.github/workflows/smm-p37-ephemeral-replica-set.yml` (tên file giữ tương thích); yêu cầu `npm ci`, MongoDB `rs0`, các kịch bản P24/P26/P36 và **cả hai bộ audit P38/P39** đều có kết quả PASS.
2. Trong CI disposable, cố tình xóa, nhân đôi hoặc làm sai số tiền một `LogBalance` và xác minh workflow phải FAIL **trước khi** có `outcome: PASS`. Chạy lại trên database mới.
3. Lưu commit SHA và log CI; kiểm thử riêng NCC sandbox sau đó. Chỉ xem xét nghiệm thu chức năng khi có bằng chứng giao dịch tích hợp và kiểm thử an toàn, không dùng số lượng unit tests thay thế.

**Trạng thái 29 mục:** 29/29 đã có mã một phần; 0/29 đã nghiệm thu đầy đủ; 29 mục còn cần hoàn thiện/nghiệm thu. P39 vẫn là bản QA, không mở checkout hoặc gửi NCC production.

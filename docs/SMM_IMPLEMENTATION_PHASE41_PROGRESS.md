# P41 – Cổng xác minh CI tổng hợp và chứng cứ QA an toàn

**Nguồn kế thừa:** `VNHOST_V454_SMM_P40_CONTINUOUS_BALANCE_CI_RECEIPT_LATEST_SAFE_SOURCE.zip`. Mã thay đổi chỉ tập trung CI/kiểm toán, không bật checkout production hay gọi NCC thật.

## Khoảng trống P40 và sửa chữa P41

1. **Job build có thể thiếu `typescript` và devDependencies.** P40 đặt `NODE_ENV=production` cho job build, nhưng chạy `npm ci` mặc định. npm có thể bỏ qua devDependencies trong môi trường này, làm thất bại `npm run typecheck` hoặc `npm run build` vì lý do phụ thuộc thay vì lỗi ứng dụng. P41 dùng `npm ci --include=dev` cho cả hai job. `NODE_ENV=production` vẫn được giữ trong job build.
2. **Biên bản MongoDB chưa gắn kết bắt buộc với kết quả build.** P41 thêm job thứ ba `verified-synthetic-ci-gate` với `needs: [synthetic-mongo-transactions, application-typecheck-build]`. Job chỉ chạy sau khi **cả hai** job trước thành công, tải artifact từ đúng workflow run và kiểm tra qua CLI chỉ đọc.
3. **Biên bản chưa phân biệt rerun.** Receipt v2 ghi `commitSha`, `runId`, **`runAttempt`**. Cổng so khớp cả ba với biến môi trường Actions hiện tại, từ chối các biên bản khác commit/run/attempt.
4. **Thiếu kiểm thử âm cho hai sổ độc lập.** P41 giữ nguyên kiểm thử âm chuỗi biến động ví P40 và bổ sung: (a) làm lệch số dư ví trên **bản sao RAM** để bắt buộc bộ kiểm toán P38 phát hiện `WALLET_MONEY_MISMATCH`, (b) bỏ một dòng CAPTURE khỏi **mảng RAM** để bắt buộc bộ kiểm toán P39 phát hiện `CI_CAPTURE_LOG_COUNT` và `CI_BALANCE_LOG_TOTAL_COUNT`. Chỉ ghi receipt sau khi cả 3 kiểm toán dương và cả 3 kiểm thử âm PASS. Không thực hiện xóa/cập nhật MongoDB để tạo kiểm thử âm.
5. **Kiểm tra độc lập nội dung receipt.** Module thuần `src/lib/smm/ephemeral-ci-receipt.ts` từ chối field lạ (phòng trường hợp lẫn secrets/PII), thiếu field, schema cũ, sai danh tính run, số lượng QA nằm ngoài giới hạn, bỏ sót negative control hoặc tự gắn `productionValidated:true`. CLI `scripts/smm-p41-verify-ci-receipt.mjs` từ chối file symlink, file lớn hơn 16 KiB và thực thi ngoài Actions.

**Tương thích tích lũy:** tên file `smm-p40-mongo-ci-receipt.json` và tên artifact `smm-p40-ephemeral-mongo-receipt` được giữ để không phá phần kiểm thử và quy ước nguồn P40; schema **nâng lên `smm-p41-ephemeral-ci-receipt-v2`** nên cổng P41 bắt buộc nhận đúng dữ liệu mới.

## Kiểm thử đã chạy trong môi trường soạn mã

| Kiểm tra | Trạng thái |
|---|---|
| `node --experimental-strip-types --import ./scripts/smm-test-register.mjs --test tests/smm-*.test.mjs` | **333/333 PASS** (9 test P41 mới) |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** |
| `node scripts/marketplace-static-smoke.cjs` | **PASS** |
| `node scripts/marketplace-parse-check.cjs` | **1.140 TS/TSX, 0 parse errors** |
| `tsc --noEmit ... src/lib/smm/ephemeral-ci-{balance-trail,receipt}.ts` | **PASS** (hai module thuần) |
| Python YAML parser | **PASS**, 3 job, đúng quan hệ phụ thuộc |
| MongoDB `rs0` thật / Docker / GitHub Actions receipt | **Chưa thực thi được** trong môi trường này |
| `npm ci`, full app typecheck / Next.js build | **Chưa xác minh chạy thành công**, không có `node_modules` của ứng dụng |
| NCC sandbox hoặc checkout production | **Không gọi / không bật** |

## Nghiệm thu khi triển khai repository thật

Chạy workflow `.github/workflows/smm-p37-ephemeral-replica-set.yml` bằng `workflow_dispatch` (không dùng secrets production). Kiểm tra **cả 3 job đều xanh**, artifact `smm-p40-ephemeral-mongo-receipt` phải chứa schema v2 và đúng GitHub SHA / run ID / run attempt. Nếu job nào không PASS, **không** được ghi nhận nghiệm thu. Chạy tích hợp MongoDB staging và NCC sandbox riêng theo quy trình kiểm soát trước khi nghĩ tới bật checkout production.

## Tiến độ thực tế 29 chức năng

- **29/29** có triển khai một phần.
- **0/29** đã hoàn thành và nghiệm thu đầu-cuối.
- **29/29** còn phải hoàn thiện/nghiệm thu, bao gồm staging transaction thực tế, NCC sandbox, RBAC toàn hệ thống, luồng người dùng/checkout production và các tính năng nâng cao chưa có worker/live integration.

Không diễn giải “333 test xanh” hay “CI workflow đã khai báo” thành “29 chức năng hoàn tất”.

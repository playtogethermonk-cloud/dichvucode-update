# P38 – Kiểm toán toàn bộ sổ QA sau workflow MongoDB CI

**Nguồn kế thừa:** `VNHOST_V454_SMM_P37_EPHEMERAL_MONGO_CI_LATEST_SAFE_SOURCE.zip`, 2.182 file. Các file không nằm trong thay đổi P38 giữ nguyên nội dung từ P37.

## Tại sao cần P38

P37 đã dựng workflow GitHub Actions với MongoDB replica set cục bộ và kịch bản P24/P26/P36. Tuy nhiên bất biến cuối P37 chỉ so số lượng đơn QA, `supplierRequestSent`, khóa nghiệp vụ trùng và **tổng tiền đang giữ**. Điều đó có thể bỏ sót các lỗi: số dư đã ghi nợ sai dù khoản giữ đúng; `CAPTURE` sai chủ; `REFUND` sai số; bản ghi không gắn với đơn nào; send-intent/review sai chủ; kết quả duyệt không gắn với lần gửi.

## Mã đã thay đổi

- `src/lib/smm/ephemeral-ci-audit.ts` (mới): **logic thuần** nhận toàn bộ snapshot CI (đơn, bút toán, send-intent, hai-admin review, từng reservation của ví). Kiểm tra tất cả bản ghi thuộc đúng khách hàng/NCC/dịch vụ giả; không có orphan hoặc businessKey trùng; mỗi đơn tuân theo `auditSmmQaLedger` P31/P34; tổng `money = 1.000.000.000 - Σ(chargedVnd - refundedVnd)`; `reservedMoney` bằng tổng đang giữ; không có lần gọi NCC; hạn mức kích thước fixture. Khi sai lệch, xuất mã lỗi và không trả PASS.
- `scripts/smm-p37-ephemeral-ci-integration.ts`: thay bước so tổng sơ lược bằng việc **đọc toàn bộ** bảng QA trong MongoDB CI và gọi bộ kiểm toán P38. `outcome: PASS` chỉ được in ra **sau khi** `errors.length === 0`; không tự sửa DB. Dữ liệu giả vẫn cô lập bằng gate P37.
- `tests/smm-p38-ci-final-audit.test.mjs` (mới): kiểm thử bộ dữ liệu mẫu 10 đơn hợp lệ; cả luồng `PARTIAL`, `CANCELED` và review hai-admin hợp lệ; cố ý làm sai `money`, `reservedMoney`, chủ bút toán, businessKey, orphan record, review token, dấu NCC, chủ NCC và khoản giữ bị thiếu.
- `tests/smm-p37-ephemeral-ci.test.mjs`: cập nhật 3 assertion kiểm tra bước final audit mới, thay cho assertion chỉ so tổng tiền từ P37.

## Kết quả thực thi tại đây

| Kiểm tra | Kết quả |
|---|---|
| `npm run test:smm:offline` | **297/297 đạt**, thêm 15 ca P38 so với P37 (282) |
| `node --test tests/marketplace-*.test.mjs` | **175/175 đạt** |
| `node scripts/marketplace-static-smoke.cjs` | Đạt |
| `node scripts/marketplace-parse-check.cjs` | **1.137 TS/TSX, 0 lỗi parse**; không phải typecheck |
| `tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck src/lib/smm/ephemeral-ci-audit.ts src/lib/smm/staging-ledger-audit.ts` | Đạt |
| `npm ci --offline --ignore-scripts --dry-run` | Đạt mức kiểm tra dry-run; **không cài dependencies** |
| `npm ci` thật, typecheck/build toàn dự án | **Chưa thực hiện được trong môi trường hiện tại** (không có `node_modules`/Docker/MongoDB) |
| GitHub Actions MongoDB thật | **Chưa chạy, chưa có bằng chứng PASS** |
| NCC sandbox/production | **Không gọi**, tính năng ghi NCC vẫn khóa |

## Cách kiểm thử tích hợp thực sự và nghiệm thu

Đưa nguồn P38 vào repository có GitHub Actions, chạy workflow `.github/workflows/smm-p37-ephemeral-replica-set.yml` và xác nhận `npm ci`, tạo local rs0, P24/P26/P36 và final **`P38 full-ephemeral-ledger-audit`** đều thành công. Khi bất kỳ đơn, sổ ví, send-intent hoặc quyết định nào sai, workflow phải dừng với mã lỗi (không in `outcome: PASS`). Lưu log CI và commit SHA làm bằng chứng. Đây chỉ là smoke **staging synthetic**, không chứng minh NCC thật hay checkout production an toàn.

**Số lượng chức năng:** 29/29 đã có mã một phần; **0/29 đã nghiệm thu đầy đủ**; **29/29 còn hoàn thiện/nghiệm thu**. P38 không tự đổi trạng thái C05/C06 khi chưa có kết quả chạy MongoDB thực tế.

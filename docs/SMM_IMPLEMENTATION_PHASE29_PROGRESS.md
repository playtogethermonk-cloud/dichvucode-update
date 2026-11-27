# VNHOST V4.5.4 + SMMPANEL2 — P29: kiểm toán hậu mãi QA chỉ đọc

**Ngày:** 2026-11-22. **Nguồn nền:** `VNHOST_V454_SMM_P28_AFTERCARE_QA_LATEST_SAFE_SOURCE.zip` (đã kiểm tra nội dung tại chỗ).

## Đã triển khai

P29 tập trung C07 và đối soát C05/C06, **không mở thêm chức năng gửi NCC**. Bổ sung bộ kiểm toán độc lập từ sổ hậu mãi QA P28 (`smm_aftercare_qa_attempts`) đối chiếu:

- Yêu cầu duy nhất/UUID, loại `CANCEL`/`REFILL`, trạng thái `PREPARED`/`ACCEPTED`/`UNKNOWN`/`REJECTED_BEFORE_SEND`, thời điểm ghi kết quả và mã tham chiếu.
- Chủ tài khoản và NCC phải khớp giữa yêu cầu, đơn `qaSandbox`, sổ dispatch mô phỏng.
- Đơn không có `upstreamOrderId` thật và các sổ không được khai báo đã gọi NCC (`supplierRequestSent=false`).
- Tiền đã CAPTURE phải khớp `reservedVnd`/`chargedVnd`, `CAPTURE` xuất hiện đúng một lần, đúng businessKey, chủ đơn, số tiền và `APPLIED`.
- `ACCEPTED` chỉ là xác nhận NCC *nhận yêu cầu*; không thể suy ra đã hủy/refill thành công hoặc hoàn tiền. Các trường hợp thay đổi trạng thái đơn cần điều tra bằng tay.
- Hai unique index `(orderId, kind)` và `(attemptToken)` phải có; thiếu index thì lệnh kiểm toán dừng, **không tự tạo/sửa index**.

**File chính:** `src/lib/smm/aftercare-audit.ts` (logic thuần), `scripts/smm-p29-aftercare-audit.ts` (báo cáo snapshot chỉ đọc, tối đa 100 bản ghi, phân trang bằng ObjectId), `tests/smm-p29-aftercare-audit.test.mjs` (10 ca), `package.json` (lệnh mới).

### Chốt an toàn

Lệnh kiểm toán yêu cầu `--execute`, `SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY`, `NODE_ENV=development`, `SMM_MODE=mock`, `SMM_CHECKOUT_ENABLED=false`, các flag QA, và DB có tên staging hợp lệ trùng tên database đang kết nối. Snapshot dùng replica set; `autoIndex` và `autoCreate` bị tắt. **Chỉ sử dụng collection read/listIndexes**; không cập nhật đơn, ví, bảng sổ, NCC, không thêm public API/cron. Báo cáo chứa mã lỗi tổng hợp, tối đa 10 ID yêu cầu để điều tra, không có link khách, số dư hoặc key NCC.

**Hướng dẫn thực thi khi có staging tách biệt:**

```bash
export NODE_ENV=development
export SMM_MODE=mock
export SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
export SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY
export SMM_AFTERCARE_AUDIT_LIMIT=50  # 1–100
# MONGODB_URI: lấy từ secret manager, KHÔNG lưu vào source/ZIP.
npm run smm:audit:aftercare:staging -- --execute
# Nếu nextCursor khác null: thêm nextCursor làm tham số sau --execute.
```

CLI thoát mã 0 khi không phát hiện bất thường, 2 khi có bản ghi bất thường, 1 khi cấu hình/DB lỗi. Kết quả chỉ phản ánh **những yêu cầu đã quét theo trang**, không thay thế kiểm toán toàn bộ DB hoặc quyết định hoàn tiền. Lưu ý: nếu MongoDB hoặc NCC chưa có môi trường kiểm thử, **không bật cờ QA hay kết nối vào database production**.

## Kiểm thử thực hiện tại phiên này

| Phép thử | Kết quả |
|---|---|
| `node --experimental-strip-types --import ./scripts/smm-test-register.mjs --test tests/smm-*.test.mjs` | **205/205 PASS** (195 P28 + 10 P29) |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** |
| `node scripts/marketplace-static-smoke.cjs` | PASS |
| `node scripts/marketplace-parse-check.cjs` | **1.126 TS/TSX, 0 parse errors** |
| `tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck src/lib/smm/aftercare-audit.ts src/lib/smm/aftercare-protocol.ts` | PASS |
| MongoDB replica set staging / NCC staging | **CHƯA CHẠY**, không có kết nối và dependencies đã cài |
| `npm run typecheck` / full Next.js build | **CHƯA XÁC NHẬN**, thiếu `node_modules` và dependencies trong nguồn |

Các kiểm thử P29 là **logic thuần và kiểm tra tĩnh**, không có test tích hợp chứng minh giao dịch DB thành công. C02/C05/C06/C07/29 mục vẫn chưa đủ nghiệm thu production.

## Số lượng và bước tiếp theo

- **29/29** mục đã có mã nền hoặc triển khai một phần; **0/29** nghiệm thu đầy đủ; **29/29** còn hoàn thiện/nghiệm thu.
- Để nghiệm thu cần cài dependencies, chạy typecheck/build, kiểm thử replica set staging với nhiều phiên đồng thời, nhận kết quả NCC sandbox chính thức, kiểm tra quyền và quy tắc tài chính; tuyệt đối không mở checkout production theo số lượng unit-test.

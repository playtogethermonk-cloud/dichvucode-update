# VNHOST V4.5.4 + SMMPANEL2 — P31: Kiểm toán định danh sổ ví QA và phê duyệt đối soát

**Ngày:** 2026-11-22. **Nguồn nền xác minh:** `VNHOST_V454_SMM_P30_ATOMIC_CATALOG_LATEST_SAFE_SOURCE.zip` (2.124 file). **Phạm vi:** C05–C06, kiểm toán **chỉ đọc MongoDB staging**, không thay đổi gửi NCC, đặt đơn, ví hay thanh toán production.

## Lỗi thực tế được khắc phục

Bộ đọc P23 trước đây chọn từ `smm_wallet_operations` **chỉ** `kind amountVnd status`. Hàm `auditSmmQaLedger` kiểm tra số tiền / số dòng theo trạng thái nhưng **không nhận `orderId`, `userId`, `businessKey`**. Một dòng có số tiền đúng nhưng thuộc tài khoản khác hoặc khóa nghiệp vụ sai có thể không được phát hiện. Bộ đọc cũng chọn thiếu trạng thái worker P27 và bằng chứng người duyệt UNKNOWN, khiến một số quy tắc kiểm toán ở helper không được thực thi trên database.

**P31 sửa mã nguồn thực tế:**

1. Thêm ngữ cảnh kiểm toán định danh `orderId`, `userId`, `providerId` vào helper **khi được cung cấp bởi công cụ đọc DB**. Mọi dòng `RESERVE`, `CAPTURE`, `RELEASE`, `REFUND` phải khớp đơn/chủ ví/khóa nghiệp vụ. `REFUND` hợp lệ của QA dùng đúng khóa `smm:<orderId>:REFUND:terminal`.
2. Đối chiếu `smm_dispatch_attempts` với chủ đơn/NCC, trạng thái worker, dấu claim và `attemptToken`; đối chiếu bản ghi duyệt UNKNOWN với đúng order/attempt, người đề xuất và người duyệt **phải khác nhau**.
3. Bộ kiểm toán P23 đọc các trường trên trong cùng **read-only snapshot transaction**, giới hạn tối đa 31 dòng bút toán cho mỗi đơn: gặp 31 dòng thì báo `JOURNAL_TOO_MANY_ROWS` thay vì vô hạn.
4. Kiểm tra **unique index đã có** trên order idempotency, business key của bút toán và send-intent/review. Nếu thiếu, lệnh kiểm toán dừng và **không tự tạo index**.
5. Cả P23 auditor và công cụ quick audit cũ tắt `mongoose.autoIndex`/`autoCreate` trước khi connect; quick audit cũng được bảo vệ bằng QA gate chung và kiểm tra định danh dòng tiền. **Quick audit không dùng snapshot nhiều collection**, vì vậy chỉ nên dùng P23 auditor khi cần bằng chứng nhất quán. Không thay đổi route production.

**Lưu ý:** Quy tắc helper cũ vẫn cho phép các bài kiểm thử thuần không có định danh (chế độ tương thích). Chỉ kết quả của CLI đã truyền identity mới được xem là kiểm tra định danh; tuyệt đối không coi kết quả thử helper không có identity là xác nhận đầy đủ sổ tiền.

## Kiểm thử đã thực thi trong P31

| Hạng mục | Kết quả |
|---|---|
| `npm run test:smm:offline` | **222/222 PASS** (213 P30 + 9 P31) |
| `npm run test:marketplace` | **175/175 PASS**; static smoke và cú pháp đều đạt |
| `node scripts/marketplace-parse-check.cjs` | **1.127 file TS/TSX, 0 parse errors** |
| TypeScript thuần `src/lib/smm/staging-ledger-audit.ts` | PASS |
| `npm run typecheck` | **FAIL** do môi trường không có `node_modules` (`mongoose`, kiểu Node, Next.js và các dependencies khác). Không xác nhận build. |
| Kiểm toán MongoDB staging / NCC sandbox | **CHƯA CHẠY** — không có staging được kết nối / NCC sandbox. |
| So sánh bản vá P30 → P31 | Các file sửa khớp sau áp dụng lên nguồn P30 sạch. |

Các bài kiểm thử mới xác minh: một dòng thuộc order khác, user khác, sai/mất business key, hoàn tiền sai khóa; send-intent sai chủ; review sai `attemptToken`, tự phê duyệt, thiếu admin và review PENDING có người phê duyệt; script chỉ đọc không auto-create.

## Cách chạy kiểm toán chuẩn trên staging (chưa chạy ở môi trường này)

```bash
npm ci
export NODE_ENV=development
export SMM_MODE=mock
export SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
export SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY
export SMM_AUDIT_LIMIT=100
# Thiết lập MONGODB_URI từ secret manager, trỏ đến MongoDB replica set staging RIÊNG.
npm run smm:audit:staging
```

Lệnh chỉ đọc tối đa 100 đơn QA/lượt. Có thể chuyển trang bằng `SMM_AUDIT_AFTER_ID` nhận giá trị `nextCursor`. **Không chạy trên production**; không dùng dữ liệu thật cho smoke. Không công bố MONGODB_URI và khóa API.

## Trạng thái dự án

**29/29** chức năng có mã nền/một phần; **0/29** chưa bắt đầu; **0/29** được nghiệm thu đầy đủ; **29/29** vẫn cần hoàn thiện hoặc nghiệm thu. Bằng chứng mới P31 cải thiện khả năng phát hiện hỏng sổ QA, **không tự giải quyết, hoàn tiền hoặc quyết toán đơn**. Checkout/NCC ghi thật vẫn khóa.

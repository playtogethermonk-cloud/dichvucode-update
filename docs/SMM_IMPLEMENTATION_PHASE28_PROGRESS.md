# VNHOST V4.5.4 + SMM P28 — Aftercare CANCEL/REFILL QA (không gọi NCC)

**Ngày:** 2026-11-22. **Nguồn nền:** `VNHOST_V454_SMM_P27_ONESHOT_WORKER_LATEST_SAFE_SOURCE.zip`.

## Phạm vi thực tế

C07 (hủy/Refill): tạo **bộ mô phỏng hậu mãi staging** tách biệt hoàn toàn với yêu cầu live `SmmAftercareRequest` hiện có. Chỉ tạo aftercare QA khi đơn QA đã được mô phỏng NCC chấp nhận và đã CAPTURE tiền, dịch vụ hỗ trợ đúng loại yêu cầu, không có upstream ID thật, sổ gửi đơn QA được xác minh.

| Tệp | Thay đổi |
|---|---|
| `src/lib/smm/aftercare-protocol.ts` | Luật điều kiện QA, phân loại phản hồi cancel/refill theo allowlist; lỗi, timeout, dữ liệu không rõ → `UNKNOWN`, không retry; `ACCEPTED` chỉ là xác nhận đã nhận yêu cầu. |
| `src/models/smm-aftercare-qa-attempt.model.ts` | Sổ riêng `smm_aftercare_qa_attempts`, unique `(orderId, kind)` và `attemptToken`; `supplierRequestSent=false` bất biến; trạng thái `PREPARED/ACCEPTED/REJECTED_BEFORE_SEND/UNKNOWN`. |
| `src/services/smm/aftercare-qa.service.ts` | Xác minh replica set staging và unique indexes, transaction tạo ý định một lần, đối chiếu CAPTURE, CAS một chiều cho kết quả tổng hợp. Không sửa SmmOrder/ví/LogBalance. |
| `scripts/smm-p28-aftercare-smoke.ts` | Kịch bản 10 trường hợp: 2 loại CANCEL/REFILL × 5 phản hồi giả lập, kiểm thử chống lặp, quyết định mâu thuẫn, snapshot sổ ví và đơn không thay đổi; có check flag, acknowledgement và DB staging. |
| `tests/smm-p28-aftercare-qa.test.mjs` | 9 ca mới: gate, eligibility, response parser, UNKNOWN, idempotency, unique indexes và giới hạn không gọi NCC/không tạo route public. |
| `.env.example`, `package.json` | Hai cờ mặc định off, thêm `smm:smoke:aftercare:staging`. |

**Không phải thực thi NCC:** `provider-client.ts` vẫn từ chối `add/cancel/refill`; không có outbound HTTP, tRPC/API/cron cho QA. Luồng yêu cầu live hiện vẫn chỉ *duyệt nội bộ* và không gọi NCC. Đơn QA mô phỏng `ACCEPTED` không bị đổi thành CANCELED; tuyệt đối **không hoàn tiền** vì ACK cancel/refill, kể cả khi nhận `{cancel:1}` hoặc `{refill:123}`. Trường hợp `UNKNOWN` giữ vĩnh viễn để rà soát, không thử lại tự động. `REJECTED_BEFORE_SEND` chỉ được tạo từ kịch bản mô phỏng **không gửi**.

## Kiểm thử đã thực hiện

| Phép thử | Kết quả |
|---|---|
| `node --experimental-strip-types --import ./scripts/smm-test-register.mjs --test tests/smm-*.test.mjs` | **195/195 PASS** (P27 186 + P28 9) |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** |
| `node scripts/marketplace-static-smoke.cjs` | PASS |
| `node scripts/marketplace-parse-check.cjs` | **1.124 TS/TSX, 0 parse errors** |
| `tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck src/lib/smm/aftercare-protocol.ts` | PASS |
| MongoDB staging replica set + `smm:smoke:aftercare:staging` | **CHƯA CHẠY**, không có DB staging và `node_modules` |
| Typecheck / build toàn dự án | **CHƯA ĐẠT**, dependencies không được cài trong môi trường hiện tại |
| API NCC sandbox / live | **CHƯA CHẠY**. Không có kết nối/ủy quyền NCC staging. |

## Cách chạy staging (có ghi QA, không phát sinh NCC)

Chỉ trên database replica set thử nghiệm tách biệt, fixture người dùng chứa **tiền thử nghiệm**, dịch vụ SMM mock có `canCancel=true` và `canRefill=true`, provider mock, unique indexes tài chính và dispatch tồn tại. Script sau khi qua chốt staging mới tạo **hai unique index** trong `smm_aftercare_qa_attempts` (không xóa/chỉnh sửa index khác), rồi ghi 10 bộ đơn/intent QA. Không chạy trên dữ liệu khách thật hoặc database production. Lệnh sẽ thoát **trước khi kết nối database** nếu không cung cấp `--execute` và acknowledgement.

```bash
export NODE_ENV=development
export SMM_MODE=mock
export SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_AFTERCARE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_P28_AFTERCARE_ACK=STAGING_P28_AFTERCARE_WRITES_ARE_OK
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
# MONGODB_URI lấy từ secret manager của staging; không commit hoặc đưa vào ZIP.
npm run smm:smoke:aftercare:staging -- --execute USER_ID SERVICE_ID
```

Cờ trong `.env.example` mặc định `false`. Không có test MongoDB thật được thực thi trong phiên lập trình này; các mệnh đề chống race/rollback ở tầng DB cần xác minh sau khi dựng staging. Kịch bản giữ lại bằng chứng để vận hành tự kiểm toán.

## Trạng thái 29 chức năng và phần tiếp theo

- **29/29** có mã nền hoặc triển khai một phần; **0/29** đã nghiệm thu chức năng đầy đủ; **29/29** còn phải hoàn thiện/nghiệm thu; không có mục nào chưa bắt đầu.
- P28 làm cứng C07 nhưng chưa hoàn thành giao tiếp `cancel/refill/refill_status` thật, nhận kết quả NCC, chính sách refund của NCC, quản lý vòng đời refill và kiểm thử staging.
- Để tiến tới nghiệm thu, cần `npm ci`, typecheck/build đầy đủ, database replica set staging với dữ liệu QA tách biệt, test chống race thực tế, NCC sandbox chính thức, kiểm thử an ninh/chống gửi trùng và thủ tục vận hành. **Không bật checkout/gửi NCC live trước khi tất cả đường tiền được chứng minh an toàn.**

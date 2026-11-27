# VNHOST V4.5.4 + SMM P27 — Worker QA one-shot, crash quarantine

**Ngày:** 2026-11-22. **Nguồn nền:** `VNHOST_V454_SMM_P26_CONCURRENCY_ROLLBACK_LATEST_SAFE_SOURCE.zip`. **Phạm vi:** C05/C06, làm cứng luồng `send-intent` QA trước khi xét kết nối NCC thật.

## Mã được bổ sung/sửa

| Tệp | Nội dung thực tế |
|---|---|
| `src/lib/smm/dispatch-worker-qa.ts` | Chính sách gating staging, điều kiện worker được claim một lần, chờ ít nhất 10 phút mới cho cách ly claim treo. Module thuần có kiểm thử trực tiếp. |
| `src/models/smm-dispatch-attempt.model.ts` | Thêm `workerState` (`PENDING`, `CLAIMED`, `DONE`, `REVIEW_REQUIRED`), `workerClaimToken`, thời điểm claim/kết thúc; index truy vấn. Giữ unique send-intent cũ. |
| `src/services/smm/dispatch-worker-qa.service.ts` | Claim nguyên tử theo `PREPARED + PENDING`, đối chiếu tiền giữ trước khi claim; chạy 1 phản hồi **giả lập**; claim không được tự thử lại; cách ly claim treo thành `UNKNOWN_UPSTREAM` trong MongoDB transaction, giữ nguyên tiền. |
| `src/services/smm/dispatch-qa.service.ts` | Ràng buộc claim token trong cùng transaction quyết toán. Bên ngoài worker không thể quyết toán attempt đã CLAIMED. Quyết định `UNKNOWN` chuyển `REVIEW_REQUIRED`. |
| `src/services/smm/mock-add-qa.service.ts` | Truyền worker claim token sang cơ chế quyết toán; không có lời gọi HTTP. |
| `src/services/smm/unknown-review-qa.service.ts` | Sau khi hai admin duyệt UNKNOWN, đóng worker state `DONE` trong cùng transaction. |
| `src/lib/smm/staging-ledger-audit.ts` | Kiểm toán trạng thái worker với trạng thái đơn/sổ gửi, tương thích bản ghi cũ chưa có workerState. |
| `scripts/smm-p27-worker-smoke.ts` | Kịch bản staging: hai worker claim đồng thời, synthetic ACCEPTED/REJECTED/TIMEOUT/PANEL_ERROR/MALFORMED, crash sau claim, cách ly và hai-admin review. **Chỉ chạy khi tự bật cờ và cung cấp fixture staging.** |
| `tests/smm-p27-worker.test.mjs` | 11 ca kiểm thử chính sách, ranh giới API, CAS, chống retry, cách ly, kiểm toán worker. |
| `.env.example` / `package.json` | Các cờ mặc định `false` và lệnh `smm:smoke:worker:staging`. |

### Bảo vệ và giới hạn

- `qaRunOneSyntheticSmmDispatch` nhận **một** đơn QA đã RESERVE + PREPARE; không tạo đơn NCC thật. CAS `workerState=PENDING` → `CLAIMED` là một chiều; retry không thể claim lần hai.
- Kết quả mô phỏng `ACCEPTED` quyết toán CAPTURE; `REJECTED_BEFORE_SEND` RELEASE; lỗi/timeout/JSON không rõ chỉ tạo UNKNOWN và **giữ nguyên tiền** chờ hai admin. Không suy đoán NCC đã từ chối khi timeout.
- Worker treo quá **10 phút** chỉ được cách ly khi trạng thái, khoản giữ và claim token khớp. `qaQuarantineStaleSmmWorkerClaim` không chuyển về `PENDING`, không gửi lại, không CAPTURE hoặc RELEASE; sau đó dùng quy trình hai-admin đã có để đối soát.
- Không có route HTTP/tRPC/cron cho worker mới. NCC adapter `provider-client.ts` tiếp tục cấm `add/cancel/refill`; `supplierRequestSent=false` vĩnh viễn trong luồng QA. **Đây không phải worker gửi NCC thật.**
- `SMM_DISPATCH_WORKER_QA_ENABLED=false`, `SMM_P27_WORKER_ACK=false`, `SMM_P27_CRASH_PROBE_ACK=false` theo `.env.example`; ngoài ra yêu cầu `NODE_ENV=development`, `SMM_MODE=mock`, `SMM_CHECKOUT_ENABLED=false`, cờ finance/dispatch và replica set test có unique indexes.
- **Schema mới**: các attempt QA cũ thiếu `workerState` sẽ không được claim tự động. Không migration tự động, tránh vô tình gửi lại đơn cũ. Cần kiểm tra index và dữ liệu QA trước khi chạy staging smoke.

### Kiểm thử đã thực sự thực hiện

| Hạng mục | Kết quả |
|---|---|
| `node --experimental-strip-types --import ./scripts/smm-test-register.mjs --test tests/smm-*.test.mjs` | **186/186 PASS** (P26: 175 + 11 ca P27) |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** |
| `node scripts/marketplace-static-smoke.cjs` | PASS |
| `node scripts/marketplace-parse-check.cjs` | **1.120 TS/TSX, 0 parse errors** |
| Typecheck module thuần P27 | PASS (`tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck`) |
| `tsc --noEmit` toàn dự án | **FAIL**, thiếu dependencies (`mongoose`, `@types/node`, Next.js, React...) vì không có `node_modules`; không được coi là build thành công |
| Smoke P27 kết nối MongoDB staging | **CHƯA CHẠY** — chưa có replica-set DB riêng, fixtures và dependencies |
| NCC HTTP, checkout, rollback/settlement production | **CHƯA CHẠY/CHƯA BẬT** |

### Hướng dẫn thực thi smoke staging (CÓ GHI DỮ LIỆU QA)

Chỉ thực hiện trên replica set MongoDB staging **tách biệt hoàn toàn**, có fixture khách với tiền giả lập, dịch vụ Default và NCC mock, hai admin riêng; các unique index của các collection tài chính phải tồn tại. `MONGODB_URI` lấy từ secret manager, không lưu vào ZIP hoặc repository. Script giữ các bản ghi staging để phục vụ audit.

```bash
export NODE_ENV=development
export SMM_MODE=mock
export SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_DISPATCH_WORKER_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_P27_WORKER_ACK=STAGING_P27_WRITES_ARE_OK
export SMM_P27_CRASH_PROBE_ACK=STAGING_P27_CRASH_IS_OK
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
npm run smm:smoke:worker:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID
```

**Không tự thay đổi các cờ mặc định trong production.** Cần cài dependencies và chuẩn bị database staging trước. Nếu script lỗi giữa chừng, xem lại các bản ghi QA; không xóa sổ hoặc ép trạng thái thủ công.

### Tiến độ 29 chức năng

- **29/29** có mã nền hoặc đã triển khai một phần; **0** chưa bắt đầu.
- **0/29** đã nghiệm thu tích hợp đầy đủ; **29/29** còn phải hoàn thiện/kiểm chứng.
- P27 bổ sung cơ chế an toàn worker QA chứ **chưa hoàn thành** C05/C06, chưa kích hoạt NCC live hoặc thanh toán ví production.
- Tiếp theo: nghiệm thu MongoDB replica set staging và kiểm chứng đầy đủ các kịch bản P24–P27, bổ sung provider sandbox thực tế nếu có endpoint thử nghiệm và chính sách tách biệt tiền NCC, cuối cùng mới đánh giá worker/checkout thật.

# VNHOST V4.5.4 + SMMPANEL2 — Tiến độ P15

**Ngày thực hiện:** 2026-11-22  
**Phạm vi tổng thể:** 29 chức năng C01–C10, A01–A12, X02–X08; X01 không nằm trong phạm vi.  
**Kết quả:** thêm cơ chế đối soát `UNKNOWN_UPSTREAM` ở chế độ **MongoDB QA staging chỉ dùng dữ liệu giả**. Chưa hoàn thành 29/29, chưa nghiệm thu database/NCC thật, chưa triển khai production. **Không tạo ZIP.**

## 1. Khôi phục và bảo toàn bản gốc

- `worktree` ban đầu chỉ còn tài liệu. Đã giải nén lại bản **P0/P1 sạch** từ `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip` và áp dụng `SMM_PHASE14_CUMULATIVE_SOURCE_CHANGES.patch` bằng `git apply --check` + `git apply`.
- Không chỉnh sửa hai ZIP gốc, không khôi phục `.env` chứa bí mật, không gửi thông tin cấu hình ra ngoài.
- Các file P14 có thật được làm nền cho P15; các hạng mục trước đây chỉ mô tả trong báo cáo nhưng không có mã vẫn không được tính là hoàn thành.

## 2. File mới và sửa

1. `src/lib/smm/unknown-review-qa.ts` — quy tắc trạng thái và phép duyệt hai người: bằng chứng **giả lập** (`QA-...`), không cho cùng một admin vừa đề xuất vừa duyệt; bắt buộc quyết định/bằng chứng khớp 100%; chỉ chấp nhận đơn sandbox `UNKNOWN_UPSTREAM` chưa quyết toán và chưa gửi NCC.
2. `src/models/smm-dispatch-review.model.ts` — collection `smm_dispatch_reviews` có **unique index `orderId`** và nhật ký đề xuất/duyệt (mã admin 1 và 2, dấu vết SHA-256, thời gian), không cho tạo hai bản đề xuất cho cùng một đơn.
3. `src/services/smm/unknown-review-qa.service.ts` — `qaProposeUnknownSmmResolution()` và `qaApproveUnknownSmmResolution()`. Cả hai gọi preflight staging QA, kiểm tra `User.admin=1`, `banned=0`. Chỉ người duyệt khác mới được quyết toán. Bước duyệt thứ hai kiểm tra lại `RESERVE` và ví, **CAPTURE hoặc RELEASE đúng một lần** với `SmmWalletOperation`, `LogBalance` khi trừ tiền, trạng thái đơn/send-intent và bản duyệt trong **một MongoDB transaction**. Hai thao tác chỉ là module nội bộ, không có route public; hoàn toàn không gọi NCC.
4. `src/services/smm/dispatch-qa.service.ts` — xuất hàm tiền kiểm `assertDispatchQaGate()` để luồng review tái sử dụng điều kiện staging và các unique index đã có; không thay đổi xử lý gửi đơn P14.
5. `.env.example` — bổ sung `SMM_UNKNOWN_REVIEW_QA_ENABLED=false` mặc định tắt, không chứa secret.
6. `scripts/smm-unknown-review-qa-preflight.ts` — kiểm tra **chỉ đọc** cờ staging, replica set và các unique index cho order, ví, dispatch và review. Không tạo index hay thay dữ liệu.
7. `tests/smm-unknown-review-qa.test.mjs` — 7 kiểm thử cho điều kiện bật, kiểu bằng chứng, điều kiện đơn, 2 người duyệt khác nhau, unique index, bất biến tài chính và không có đường API công khai.

## 3. Luồng thiết kế QA

1. Tạo đơn/giữ tiền trên staging bằng QA finance P11 (nếu đã có index và dữ liệu giả).
2. Tạo send-intent và đánh dấu kết quả `UNKNOWN` bằng QA dispatch P14; **không gửi request đến NCC**.
3. Admin QA A đề xuất `ACCEPTED` hoặc `REJECTED` với mã bằng chứng giả `QA-TESTCASE_2026_001`.
4. Admin QA B (**ID khác A**) xác nhận cùng quyết định và cùng bằng chứng.
5. MongoDB transaction ghi bản duyệt + một trong hai kết quả:
   - `ACCEPTED`: CAPTURE khoản giữ, ghi `LogBalance`, chuyển `PROCESSING`.
   - `REJECTED`: RELEASE khoản giữ, chuyển `REJECTED`.
6. Lặp lại yêu cầu từ B trả kết quả idempotent; không trừ/hoàn hai lần. Không có cơ chế thử lại đơn NCC, kể cả khi kết quả không rõ.

**Điểm quan trọng:** Bằng chứng `QA-...` chỉ dành cho kịch bản giả lập. Không được dùng quyết định nội bộ từ bản QA này để xác nhận NCC thật đã nhận/từ chối đơn. Một quy trình production phải có bằng chứng NCC đáng tin cậy và kiểm thử tương tác hai hệ thống trước khi được thiết kế/mở khóa riêng.

## 4. Khóa an toàn

Luồng QA chỉ có thể được gọi bằng mã nội bộ sau khi bật **đồng thời** các công tắc dưới đây trên một MongoDB staging replica set tách biệt, có tài khoản thử và index được tạo/kiểm tra riêng:

```dotenv
NODE_ENV=development
SMM_MODE=mock
SMM_CHECKOUT_ENABLED=false
SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT
SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT
SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY
```

`.env.example` **mặc định tất cả cờ QA đều tắt**, các dòng trên chỉ là mô tả cách thử nghiệm không được sử dụng ở production.

## 5. Kiểm thử lượt này

- `node --experimental-strip-types --test tests/smm-*.test.mjs`: **75/75 PASS** (logic + kiểm tra cấu trúc, KHÔNG phải transaction MongoDB thật).
- `node --test tests/marketplace-*.test.mjs`: **175/175 PASS**.
- `node scripts/marketplace-static-smoke.cjs`: **PASS**.
- `node scripts/marketplace-parse-check.cjs`: **1.052 file TS/TSX, 0 parse errors**.
- `tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck src/lib/smm/unknown-review-qa.ts`: **PASS** (module thuần).
- Patch `P14→P15` và `P1→P15`: `git apply --check` và đối chiếu byte **72/72 file** sau khi áp dụng tích lũy từ bản P1 sạch.

**Không thể nghiệm thu:** `npm run typecheck` và `npm run build` toàn dự án (thiếu dependencies), MongoDB replica set (không có `mongod` hoặc kết nối staging), hai admin thao tác đồng thời, lỗi mạng NCC, live dispatch/refill/cancel và production.

## 6. Ranh giới bảo mật và công việc tiếp theo

- Không có API/trang khách/admin gọi các service QA mới. Không thêm route gửi NCC, không bật ví thật, không chạy cron mới.
- Việc dùng hai người duyệt chỉ áp dụng kịch bản dữ liệu giả; chưa triển khai bằng chứng NCC production.
- Ưu tiên kế tiếp: chuẩn bị môi trường có Node dependencies + MongoDB staging replica set, chạy thực nghiệm transaction và index, kiểm tra tranh chấp đồng thời; sau đó mới thiết kế worker gửi NCC thật có phân biệt PREPARED/IN_FLIGHT/UNKNOWN và idempotency theo khả năng NCC.
- Các nhóm chưa đủ: C05–C07, C09 giao dịch, A01–A03 thực thi thật, Affiliate/AI/Child Panel/RBAC/X03–X08 theo kế hoạch 29 mục.

**Bảo toàn:** `docs/SMM_PHASE15_DELTA_SOURCE_CHANGES.patch` là P14→P15; `docs/SMM_PHASE15_CUMULATIVE_SOURCE_CHANGES.patch` là P1→P15, có thể áp dụng trực tiếp lên bản P1 sạch. Không có ZIP mới.

# VNHOST V4.5.4 + SMMPANEL2 — Tiến độ triển khai P10 (2026-11-21)

## Phạm vi bất biến

Đúng 29 mục: **C01–C10, A01–A12, X02–X08**, không triển khai X01. **Không tạo ZIP, không ghi đè hai ZIP gốc, không triển khai production.** Giao dịch thật và thao tác ghi NCC vẫn bị khóa.

## 1. Điểm xuất phát và khôi phục mã

Đầu lượt, `worktree/` chỉ có `docs/`, không có mã ứng dụng. Đã khôi phục 1.851 file từ `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip` và áp dụng thành công `docs/SMM_PHASE9_SOURCE_CHANGES.patch`. Các báo cáo P2–P8 không có mã nguồn tương ứng trong phiên này nên **không được đánh dấu triển khai thực tế**.

Đã tạo **bản vá tích lũy P10** `docs/SMM_PHASE10_CUMULATIVE_SOURCE_CHANGES.patch`: chứa khác biệt mã nguồn giữa P1 và trạng thái hiện tại (bao gồm P9 + P10), **11 file sửa, 26 file thêm, 0 file xóa**. Kiểm tra `git apply --check` và `git apply` trên một bản P1 sạch thành công; so khớp SHA-256 đối với các file then chốt. Đây là **patch văn bản, không phải ZIP**.

## 2. Những gì có mã thực tế vừa triển khai trong P10

### A01/A02/A03 — Xem trước đặt lịch / Dripfeed / nhiều link

- `src/lib/smm/batch-plan.ts`: mô hình lịch thuần không ghi database. Chuẩn hóa link HTTPS, loại trùng, chặn IP trực tiếp/credential, 1–20 link, 1–20 đợt, tối đa 200 đơn con, chạy trong 90 ngày, giãn cách tối thiểu 5 phút nếu nhiều đợt.
- Tổng số lượng **cho mỗi link** được chia thành các đợt theo thương số/phần dư, không mất số lượng; kiểm tra min/max **từng đợt**.
- `src/services/smm/batch-preview.service.ts`: kiểm tra `Default` đã duyệt, NCC đang hoạt động, giá theo tier của user; tính giá **từng đơn con**, cộng bằng `BigInt`, trả kết quả `indicative=true`, `checkoutEnabled=false`.
- `src/trpc/routers/smm.router.ts` thêm `previewBatch` với Zod chặt và rate limit. UI `/smm/plan` hiển thị lịch UTC, tiền VND, 50 dòng đầu; nút mua luôn disabled.
- **Không tạo SmmOrder, SmmJob, không giữ ví hoặc gửi NCC.** Chưa hoàn thành trọn A01/A02/A03.

### C09 — REST SMMv2 chỉ đọc, khóa riêng

- `src/models/smm-api-key.model.ts`: mỗi user tối đa một khóa (unique), lưu SHA-256, prefix, expiry 90 ngày, status, IP whitelist, per-key RPM; không dùng `ApiKey` của `/api/agency/*` và không thừa hưởng scope `*`.
- `src/services/smm/api-key.service.ts`: tạo/rotate/revoke khóa từ phiên VNHOST, khóa plain chỉ trả **một lần**, so hash constant-time, kiểm tra user banned và expiry. Rate-limit MongoDB qua `src/models/smm-api-rate-window.model.ts` dùng unique theo key+minute.
- `src/app/api/v2/route.ts`: **POST form-urlencoded** tối đa 8 KiB, chỉ `services`, `balance`, `status` (một đơn hoặc đến 50 đơn). Tra trạng thái bằng `{ userId, _id }`; không trả dữ liệu user khác. Giá trả trong **VND**. `start_count`/`remains` bằng `null` vì mô hình P1 chưa có số liệu đối soát NCC; không bịa tiến độ.
- Hành động `add`, `cancel`, `refill`, `refill_status` **không được phép**. Không có code gửi NCC, giữ/trừ/hoàn tiền trong route API này.
- Cờ `SMM_READONLY_API_ENABLED=false` mặc định; ngay cả khi SMM_MODE=mock/live, API không hoạt động nếu chưa bật cờ. Trang `/smm/api` quản lý key và hướng dẫn giới hạn chỉ đọc.
- Khóa có IP whitelist sẽ bị từ chối nếu hệ thống không có địa chỉ IP được lấy từ proxy **đáng tin cậy**. Không tin `X-Forwarded-For` client cung cấp. `SMM_TRUSTED_CLIENT_IP_HEADER` chỉ cấu hình sau khi xác nhận reverse proxy ghi đè header nguồn.
- Tạo/thu hồi khóa ghi nhật ký theo cơ chế `insertLog` VNHOST, không ghi khóa plain vào log.
- **Chưa hoàn thành C09:** cần thêm giao dịch `add/cancel/refill` chỉ sau nghiệm thu ví/NCC, cần DB thật để kiểm chứng auth/rate-limit/index, cần đánh giá hợp đồng SMMv2 với đại lý.

### P0 — Công cụ preflight MongoDB chỉ đọc

- `scripts/smm-db-preflight.ts`: xem replica-set topology và những unique index theo collection SMM, không tạo index hoặc thay dữ liệu.
- Chỉ chạy nếu `NODE_ENV != production`, có `MONGODB_URI` và `SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY`.
- Chưa thể chạy vì môi trường này không có MongoDB staging/dependencies.

## 3. Trạng thái phạm vi 29 mục — theo file hiện tồn tại

| Mã | Tình trạng trong mã hiện tại | Thiếu để nghiệm thu |
|---|---|---|
| C01 | Có model NCC, adapter đọc, quản trị | NCC staging, SSL/DNS/rate-limit E2E |
| C02 | Có đồng bộ danh mục có kiểm soát | Kiểm thử DB index, sync large/catalog drift |
| C03 | Có tính giá tier và cấu hình markup | Snapshot khi thanh toán thật |
| C04 | Có danh mục và báo giá | Form các loại dịch vụ, thanh toán và tạo đơn |
| C05 | Model ví SMM mới chỉ là cấu trúc; chưa có checkout | MongoDB transaction/ledger và nghiệm thu |
| C06 | Có model trạng thái nhưng chưa có đối soát tiền | Worker, reconciliation, refund |
| C07 | Chưa có luồng hủy/Refill thực | NCC API + state machine + phê duyệt |
| C08 | Quản trị NCC/danh mục | Quản trị đơn SMM, lịch sử và audit |
| C09 | Có API chỉ đọc và khóa SMM riêng | API ghi, kiểm thử DB/ratelimit/end-to-end |
| C10 | Chưa có dashboard tài chính SMM | Báo cáo từ ledger reconciled |
| A01 | Xem trước lịch | Tạo job/persistence/dispatch |
| A02 | Xem trước Dripfeed | Job theo từng đợt, hủy/chạy lại an toàn |
| A03 | Xem trước nhiều link | Batch transaction và trạng thái từng đơn |
| A04 | Chưa có | AI bình luận, duyệt tay, moderation |
| A05 | Giá VIP/CTV/đại lý có mã P9 | Test DB, snapshot giá giao dịch |
| A06 | Chưa có | Mở rộng AI chat chung cho SMM |
| A07 | Chưa có | SMM notification qua Email/Telegram VNHOST |
| A08 | Coupon SMM chỉ preview | Commit/rollback dùng mã và affiliate |
| A09 | Chưa có | Quick reply + AI dịch ticket |
| A10 | Chưa có | Import chọn lọc an toàn MySQL |
| A11 | Chưa có | Tenant/Child Panel provisioning & cô lập |
| A12 | Chưa có | Admin API cập nhật đơn có quyền hạn |
| X02 | Tỷ giá hiển thị danh mục SMM | Mở rộng toàn UI/Child Panel/báo cáo |
| X03 | Chưa có | I18n có cấu trúc |
| X04 | Chưa có | RBAC chi tiết |
| X05 | Chưa có | Quản lý phiên nâng cao |
| X06 | Chưa có | Menu/theme cấu hình động |
| X07 | Chưa có | Retention/UTM |
| X08 | Chưa có | Hỗ trợ phiên có consent và audit |

## 4. Kết quả kiểm thử đã chạy trên mã hiện tại

| Kiểm tra | Kết quả | Giới hạn |
|---|---|---|
| `node --experimental-strip-types --test tests/smm-*.test.mjs` | **37/37 PASS** | Unit/nguồn tĩnh, không chạm DB |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** | Hồi quy logic Marketplace |
| `node scripts/marketplace-static-smoke.cjs` | **PASS** | Static smoke |
| `node scripts/marketplace-parse-check.cjs` | **1026 TS/TSX, 0 lỗi parse** | Không phải typecheck |
| `tsc --noEmit ... src/lib/smm/{api-contract,batch-plan}.ts` | **PASS** | Kiểm tra kiểu cho 2 module thuần |
| Cumulative patch P1→P10 | **`git apply --check` và áp dụng thành công** | Không kiểm tra runtime |
| `npm run typecheck`, `npm run build` | **Chưa chạy được** | Không có node_modules |
| MongoDB replica set, NCC staging | **Chưa thử** | Chưa kích hoạt chức năng giao dịch |

## 5. Điều kiện khóa và công việc kế tiếp

- `SMM_MODE=disabled`, `SMM_CHECKOUT_ENABLED=false`, `SMM_READONLY_API_ENABLED=false` trong `.env.example` (không chứa secrets thật).
- Luồng thực phải có: MongoDB transaction + journal bất biến, idempotency tài chính, ủy quyền rõ ràng, job lease/unknown state, đối soát NCC, test lỗi mạng/partial/cancel/refill, khả năng rollback.
- Sau khi có staging replica set và dependencies hợp lệ, chạy `npm ci`, `npm run typecheck`, `npm run build`, preflight read-only, test integration và các bước P2–P7 còn thiếu trước khi bật giao dịch.
- Chỉ tạo ZIP cuối cùng sau khi đạt **29/29 chức năng + nghiệm thu**. Không có ZIP nào mới trong lượt này.

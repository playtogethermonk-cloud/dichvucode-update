# VNHOST V4.5.4 + SMMPANEL2 — triển khai P11 (2026-11-21)

## Phạm vi

Danh sách vẫn là **C01–C10, A01–A12, X02–X08 (29 mục)**; không có X01. Chỉ sửa bản sao tại `worktree/`; không sửa ZIP nguồn, không tạo ZIP trung gian, không chạy production, không kết nối NCC ghi đơn.

## Nguồn mã được xác minh

Đầu lượt làm việc, `worktree/` chỉ có `docs` (không có source). Đã giải nén trực tiếp từ `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip` và chạy `git apply docs/SMM_PHASE10_CUMULATIVE_SOURCE_CHANGES.patch` thành công. Các chức năng P2–P8 chỉ có báo cáo mà không có file tương ứng **không được tính là đã triển khai/kiểm thử**. Từ nền P10 đã khôi phục, P11 thêm mã thật như sau.

## Mã mới của P11

1. `src/lib/smm/staging-finance.ts`: xác thực đúng DB staging, trạng thái mock, QA flag; fingerprint nội dung request, giới hạn VND nguyên, kiểm tra điều kiện refund/partial.
2. `src/services/smm/staging-finance.service.ts`: lệnh thao tác QA **không được import bởi route**; dùng MongoDB `session.withTransaction` với readConcern snapshot / writeConcern majority:
   - `qaReserveSmmOrder`: dùng snapshot giá của NCC và cấp khách; ghi order `RESERVED`, tăng `User.reservedMoney`, thêm embedded `balanceReservations.<orderId>`, thêm `SmmWalletOperation:RESERVE` cùng transaction. Kiểm tra unique index tồn tại trước khi ghi.
   - `qaResolveSmmReservation(CAPTURE)`: giảm `money` và `reservedMoney`, chuyển embedded reservation sang `consumed`, ghi `LogBalance` và journal CAPTURE cùng transaction.
   - `qaResolveSmmReservation(RELEASE)`: giảm `reservedMoney` (không trừ money), chuyển reservation `released`, ghi journal RELEASE cùng transaction.
   - `qaFinishSmmOrder(COMPLETED/CANCELED/PARTIAL)`: hoàn tiền chỉ khi đã CAPTURE và theo điều kiện nghiêm ngặt, ghi User, SmmOrder, journal REFUND và LogBalance cùng transaction, không hoàn tiền lần hai.
   - Mọi ID/amount, số dư còn lại, CAS availability, idempotency được kiểm tra. Không thể gửi đơn upstream vì service không import provider-client/fetch/axios.
3. `src/models/smm-order.model.ts`: bổ sung snapshot giá, dấu `qaSandbox`, số tiền giữ, fingerprint yêu cầu. SMM order không dùng collection đơn Hosting/VPS/Marketplace.
4. `src/lib/smm/staging-ledger-audit.ts`: kiểm tra bất biến cho `RESERVED / PROCESSING / COMPLETED / PARTIAL / CANCELED`, phát hiện journal trùng hoặc thiếu và sổ tiền sai lệch; cho phép bản ghi reservation đã kết thúc bị VNHOST dọn sau thời gian lưu giữ, nhưng không bỏ qua reservation đang giữ.
5. `scripts/smm-finance-qa-cli.ts`: tiện ích thủ công thực thi trên **staging đã cách ly**; không có API HTTP/cron tự động.
6. `scripts/smm-finance-staging-audit.ts`: kiểm tra đối soát ở chế độ **chỉ đọc**, tối đa 1.000 đơn sandbox gần nhất; không thay dữ liệu.
7. `.env.example`: chỉ thêm 2 cờ an toàn mặc định tắt, không đưa secret thật.
8. `tests/smm-staging-finance.test.mjs`, `tests/smm-staging-ledger-audit.test.mjs`: kiểm thử giới hạn bật/tắt, idempotency, trạng thái và nhật ký.

## Khóa an toàn bắt buộc

Lệnh CLI thay đổi **tiền staging thực** nên chỉ được chạy với tài khoản và số dư GIẢ, không dùng dữ liệu production sao chép sang. Có 5 điều kiện đồng thời:

- `NODE_ENV=development`
- `SMM_MODE=mock`
- `SMM_CHECKOUT_ENABLED=false`
- `SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT`
- `SMM_FINANCE_STAGING_DB_NAME=<tên database staging/test/qa/sandbox>` **khớp chính xác** tên DB đang kết nối từ `MONGODB_URI`.

Đồng thời, DB phải là MongoDB replica set, các collection `smm_orders` và `smm_wallet_operations` phải có unique index đúng cấu trúc. Khi thiếu các điều kiện, lệnh viết tiền từ chối chạy. Các endpoint công khai tiếp tục **không** import module giao dịch QA, và adapter NCC chỉ hỗ trợ đọc.

## Quy trình QA khi đã có staging thực sự

1. Cài dependencies từ lockfile (`npm ci`), tạo MongoDB staging replica set riêng, seed **user ảo** có số dư ảo, provider mock và dịch vụ Default được admin duyệt. Tuyệt đối không copy khóa bí mật, ví hoặc user production.
2. Dùng `SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY` và `npx tsx scripts/smm-db-preflight.ts` để kiểm tra unique index. Nếu thiếu, phải tạo index trên database staging bằng quy trình migration có review rồi chạy lại; script preflight không tự tạo.
3. Khi đáp ứng đủ các cờ, chạy `npx tsx scripts/smm-finance-qa-cli.ts help` và thử: reserve 2 lần cùng key; reserve trùng key khác thông tin; capture 2 lần; release sau capture; refund Partial/Canceled nhiều lần; sai số dư; hai phiên đồng thời và retry unknown commit. Chụp snapshot `User.money`, `reservedMoney`, `LogBalance`, `SmmWalletOperation` để đối chiếu.
4. Với chế độ chỉ đọc `SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY`, chạy `npx tsx scripts/smm-finance-staging-audit.ts` để kiểm tra bất biến sổ; lỗi phải điều tra thủ công.
5. Sau đó thử `npm run typecheck` và `npm run build`, kiểm tra regression VNHOST/Hosting/VPS/Marketplace trước khi cân nhắc C05 production.

## Kiểm thử đã thực chạy trong lượt P11

- `node --experimental-strip-types --test tests/smm-*.test.mjs`: **46/46 PASS** (pure logic + static checks, KHÔNG có DB).
- `node --test tests/marketplace-*.test.mjs`: **175/175 PASS**.
- `node scripts/marketplace-static-smoke.cjs`: **PASS**.
- `node scripts/marketplace-parse-check.cjs`: **1.031 file TS/TSX, 0 parse error** (KHÔNG phải typecheck).
- `npm run typecheck`, `npm run build`: chưa chạy được, chưa có `node_modules` của project.
- MongoDB staging transaction & NCC staging: chưa có kết nối; không tuyên bố đã qua integration.

## Điều kiện nghiệm thu còn thiếu

C05 chưa hoàn chỉnh: phải test Mongo replica set và xác định cơ chế live, multi-tenant/affiliate/coupon, worker idempotency. C06/C07 chưa tự đối soát provider hoặc gửi cancel/refill; P11 chỉ mô phỏng QA. Các mục A01/A02/A03 mới ở dạng xem trước theo P10. Mục A08 chỉ báo giá coupon chưa ghi nhận lượt dùng trong giao dịch. A04, A06, A07, A09–A12, X03–X08 chưa có file triển khai tương ứng trong nền hiện tại. **Không thể kết luận hoàn thành 29/29.**

## Không đóng gói

Không tạo bất kỳ ZIP nào trong lượt P11. Chỉ giữ `worktree`, tài liệu và patch văn bản tích lũy để phục hồi ở lượt sau.

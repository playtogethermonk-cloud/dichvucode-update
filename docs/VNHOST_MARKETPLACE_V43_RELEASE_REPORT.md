# VNHost Marketplace V4.3 — Báo cáo triển khai mã nguồn

**Nguồn:** `vnhost_marketplace_v42.zip` + phân tích tham chiếu `gcmmo.txt` do người dùng cung cấp.  
**Mục tiêu:** cải tiến một bản V4.3, giữ nhận diện VNHost, chính sách escrow mặc định **7 ngày / 168 giờ kể từ giao hàng hoàn tất**.  
**Phạm vi môi trường:** chỉ mã nguồn/offline; **KHÔNG kết nối hoặc sửa production; KHÔNG đụng dữ liệu tiền thật**.

## 1. Tổng kết trung thực

Bản V4.3 đã cập nhật các đường nghiệp vụ escrow và những phần trải nghiệm liên quan; **chưa được xác nhận sẵn sàng chạy production** vì không thể cài đủ node_modules, chạy Next build/typecheck hay kiểm thử MongoDB replica set và giao dịch thật trong môi trường bàn giao. Cần một vòng nghiệm thu staging trước khi triển khai.

### 14 hạng mục theo kế hoạch đã duyệt

| # | Hạng mục | Kết quả trên mã nguồn / giới hạn |
|---|---|---|
| 1 | Escrow 7 ngày | **Đã thay đổi mã:** default 168 giờ; snapshot `escrowHours` tại checkout, `reviewDeadlineAt` khi giao đủ; worker chỉ xử lý đơn có deadline thực; không cho xác nhận nhận hàng hoặc bác khiếu nại giải ngân sớm. Đơn cũ dùng tool review-only/staging migration. |
| 2 | Buyer Marketplace | **Đã cải thiện UI:** nhãn bảo vệ, lọc nhanh bán chạy/mới, giao tự động, chip danh mục, trang đơn hiện deadline; giữ header/SEO và khả năng so sánh gốc. |
| 3 | Seller Center | **Đã cải thiện:** thông tin chờ quyết toán và snapshot deadline trên đơn; dashboard/đăng ký/quản lý shop V4.2 được giữ nguyên. |
| 4 | Giao tự động/thủ công/API | **Đã tích hợp 168h vào từng đường giao hoàn tất**, bao gồm checkout kho, giao tay, nhập qua API, recovery và đối soát giao thiếu. Chưa test tích hợp đầu-cuối. |
| 5 | Ví & thanh toán | **Bảo tồn code gốc** transaction, wallet reservation, journal, chống mua lại; chưa chạy test đối soát trên MongoDB staging. |
| 6 | Khiếu nại/bảo hành | **Đã bảo vệ:** có thể khiếu nại đến deadline; `RELEASE` Admin chỉ giải quyết trạng thái tranh chấp, không giải ngân trước hạn; hoàn một phần có quyết toán chỉ sau deadline; hoàn toàn bộ vẫn được phép trong tranh chấp. Bảo hành gốc không đổi. |
| 7 | Độ uy tín Seller | **Đã nối dữ liệu thật**: xếp hạng đơn hợp lệ trong 90 ngày và đánh giá thực tế từ đơn completed, không giả chỉ số. Review/ranking V4.2 được giữ. |
| 8 | Danh mục số | **Đã thêm gợi ý 9 nhóm hợp pháp** trên form đăng bán, không xóa taxonomy cũ; chưa áp phân loại mới bắt buộc ở DB. |
| 9 | Admin | **Đã nâng cấp**: deadline từng đơn, quyết định tranh chấp an toàn, cấu hình giờ giữ tiền có lý do, lưu nhật ký bất biến trong transaction. |
| 10 | Voucher/Combo/Flash | **Giữ module từ V4.2**; không sửa các quy tắc ưu đãi khi chưa có integration test; vẫn cần QA staging. |
| 11 | Ads/Premium/Analytics | **Giữ module từ V4.2**; không thay đổi business rules khi chưa thể kiểm thử conversion, fee và thanh toán. |
| 12 | Community | **Giữ Community V4.2** và thêm liên kết khám phá ở catalog; liên kết sản phẩm → Community đã có từ V4.2. |
| 13 | Thông báo | **Đã bổ sung nhắc Buyer 24 giờ trước deadline** với cờ tránh gửi trùng từ worker; giữ notifications hiện hữu. |
| 14 | Bảo mật/kiểm thử | **Đã làm:** quét parse TypeScript, chạy static smoke và test pure; có guard migration staging, không đóng gói `.env`. **Chưa làm được:** Next typecheck/build, E2E, real wallet/DB tests. |

## 2. Quy tắc tài chính V4.3

- Mặc định `168h`, Admin có thể thay đổi **24–720 giờ** cho những đơn mua **sau** khi đổi chính sách (cần tối thiểu 12 ký tự lý do; nhật ký `MarketplaceFinanceSettingsAudit`). Nếu Admin không thay đổi, mọi đơn mới theo **7 ngày**.
- Snapshot `escrowHours` ghi tại thời điểm mua; sau khi hàng **giao hoàn tất**, ghi `reviewDeadlineAt = deliveredAt + escrowHours`. Không tính thời gian từ lúc đặt hoặc nạp ví.
- Snapshot deadline không thay đổi khi cấu hình global thay đổi. Buyer xác nhận nhận đủ hàng chỉ ghi `receiptAcknowledgedAt`.
- Auto-settle yêu cầu `DELIVERED`, `CHARGED`, đã có deadline hợp lệ và đã đến hạn. `DISPUTED`, `REFUNDED`, `RECONCILING`, `RESERVED`, đơn thiếu snapshot đều không auto-settle.
- Admin bác khiếu nại: chuyển đơn về `DELIVERED` có nhật ký xử lý, worker tự quyết toán khi đến deadline; hoàn toàn bộ tranh chấp được phép ngay; hoàn một phần có trả tiền Seller chỉ được xử lý sau deadline.
- Đơn V4.2 chưa có `reviewDeadlineAt`: vẫn có quyền mở khiếu nại theo thời hạn legacy fallback 168 giờ, nhưng **không tự động giải ngân** trước khi được migration rà soát.
- Không sửa các đơn `COMPLETED`, `REFUNDED`, `CANCELLED`; không hồi tố giao dịch đã quyết toán hoặc ngân hàng đã trả.

## 3. Chuyển đổi đơn cũ — không chạy tự động

File: `scripts/marketplace-escrow-v43-migration.ts`.

**Điều kiện:** cấu hình database TEST/STAGING sử dụng MongoDB replica set, đã sao lưu, tạm dừng Marketplace worker, đủ quyền staging. `MONGODB_URI` phải được cung cấp trực tiếp qua môi trường; không đưa mật khẩu vào tài liệu hay ZIP.

1. Cài dependencies (`npm ci`) trên môi trường có mạng, cấu hình test/staging; `npm run typecheck`, `npm run build`, `npm run test:marketplace` và `npm run db:preflight:marketplace`.
2. Chạy **dry run (không ghi DB)**: `npm run db:preview:marketplace-escrow-v43` sau khi thiết lập `MONGODB_URI` tới database có tên chứa `staging/test/dev`.
3. Đối chiếu số lượng `safelyMigratable`, `pendingUndelivered`, `olderThanSevenDaysNeedsManualReview`, xác minh order ledger và giao hàng thực tế. Các đơn đã giao hơn 7 ngày **không được tool tự sửa để auto-settle**; phải review thủ công và thiết kế quyết định riêng.
4. Trên staging đã sao lưu, mới đặt biến `MARKETPLACE_ESCROW_V43_ALLOW_STAGING_WRITE=true`, `MARKETPLACE_ESCROW_V43_OPERATOR=ten_nguoi_van_hanh` và thực hiện: `npx tsx scripts/marketplace-escrow-v43-migration.ts --apply --ack=I_REVIEWED_STAGING_ESCROW_REPORT`.
5. Kiểm tra `MarketplaceEscrowMigrationAudit`, `MarketplaceEscrowMigrationRun`, hạn của từng đơn, số dư, dispute và journal, rồi mới bật lại worker staging. Không dùng script này trên production; script từ chối `NODE_ENV=production` và database không có tên staging/test/dev.

**Lưu ý:** Đây là code migration để người vận hành chạy sau khi rà soát; trong lượt bàn giao này không có kết nối MongoDB, nên **chưa có đơn cũ nào được thay đổi**.

## 4. Kiểm thử đã thực hiện (offline)

- `node scripts/marketplace-parse-check.cjs`: **976 file TS/TSX, 0 lỗi parse**.
- `node scripts/marketplace-static-smoke.cjs`: **PASS**, kiểm tra 18 file và 6 router trọng yếu.
- `node --test tests/marketplace-escrow-v43.test.mjs tests/marketplace-policy.test.mjs`: **13/13 test PASS**.
- Bộ test Marketplace tổng thể tại V4.3: **127 ca, 113 PASS, 14 FAIL**. Kiểm tra lại trực tiếp ZIP V4.2 gốc: **122 ca, 108 PASS, 14 FAIL**. 14 ca lỗi tồn tại sẵn trong nguồn V4.2; các bài test mới đều PASS. Chưa thể kết luận các lỗi cũ là lỗi chức năng hay lỗi assertion cấu trúc/format khi không có môi trường integration.
- `npm ci --offline` không thể tải gói thiếu (`ENOTCACHED`), thử registry cũng lỗi DNS (`EAI_AGAIN`). Vì vậy `npm run typecheck`, `npm run build`, E2E và DB preflight **chưa đạt điều kiện chạy**. Quét parse không thay thế được các kiểm thử này.

## 5. An toàn bản phát hành

- Gói ZIP **không chứa `.env` lấy từ bản V4.2** (có thể có bí mật). Sử dụng `.env.example` rồi tự thêm cấu hình an toàn, tuyệt đối không commit secrets.
- Trước khi đưa lên production: chạy đủ các bài kiểm thử, staging DB migration, wallet/ledger reconciliation, kiểm tra chính sách sản phẩm và pháp lý đối với cơ chế thu/giữ/chi tiền nhiều Seller tại Việt Nam.
- Những chức năng V4.2 như quảng cáo, Premium, Flash Sale, cộng đồng và Admin API được giữ nguyên; việc giữ lại không đồng nghĩa tất cả đã được nghiệm thu production.

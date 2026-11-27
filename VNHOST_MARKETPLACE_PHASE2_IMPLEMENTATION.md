# VNHost Marketplace 2.0 — Phase 2 implementation notes

**Ngày:** 2026-11-17  
**Đầu vào:** `vnhost_marketplace_phase1.zip` (đã tích hợp VNHost nền tảng + ShopClone7 tham khảo).  
**Đầu ra:** `vnhost_marketplace_phase2.zip`.  
**Trạng thái:** **BẢN PHÁT TRIỂN / CHƯA ĐƯỢC XÁC NHẬN SẴN SÀNG PRODUCTION**. Không chạy đơn hàng tiền thật cho tới khi hoàn thành mục Kiểm thử bắt buộc.

## 1. Nguyên tắc theo yêu cầu người dùng

1. Trang chủ và `/dashboard` hướng đến chợ tài nguyên MMO; responsive mobile/tablet/desktop.
2. Giữ menu cha–con các dịch vụ VNHost cũ (mã nguồn, cronjob, domain, proxy, VPS, hosting, logo, website) và các đường dẫn cũ.
3. Người dùng nộp hồ sơ Seller, **Admin duyệt hồ sơ mới có quyền bán**. Seller được duyệt đăng sản phẩm hợp lệ **không chờ Admin duyệt từng sản phẩm**; quản lý vi phạm theo báo cáo/hậu kiểm.
4. Seller **chỉ** `INSTANT_STOCK` và `MANUAL`, **không thể kết nối/mua qua supplier API**. Nguồn hàng ShopClone7 thuộc riêng Admin và gian hàng chính thức của VNHost.
5. Luồng tiền/đơn bảo vệ người mua: giữ tiền, giao hàng, thời hạn kiểm tra, quyết toán/hoàn tiền và đối soát.

## 2. Đã viết thêm trong Phase 2

### Thanh toán Seller và sổ cái

- `src/features/marketplace/finance-models.ts`: `MarketplaceSellerBalance`, `MarketplaceSettlement`, `MarketplaceJournal`, `MarketplaceWithdrawal`, `MarketplaceSettings`.
- `src/features/marketplace/finance.ts`: `settleMarketOrder`, `refundMarketOrder`, `requestMarketWithdrawal`, `decideMarketWithdrawal`; transaction MongoDB và journal theo eventKey (giải ngân, hoàn tiền, giữ tiền khi rút, đánh dấu đã trả).
- Phí sàn mặc định 5% (500 điểm cơ bản), thời gian kiểm tra 48h, rút tối thiểu 50.000đ; Admin có thể cấu hình; giao dịch gian hàng do tài khoản Admin vận hành không áp dụng phí Seller.
- `src/trpc/routers/marketplace-finance.router.ts`: API tài chính Seller + Admin; dữ liệu tài khoản ngân hàng mã hóa khi lưu, Admin mới xem để xử lý yêu cầu.
- `src/app/seller/finance/page.tsx`: tiền chờ quyết toán, khả dụng, lịch sử yêu cầu rút và biểu mẫu.
- `src/app/adminPanel/marketplace/finance/page.tsx`: cấu hình chính sách, duyệt rút, nhập mã giao dịch ngân hàng, xử lý tranh chấp.
- **Không tích hợp chuyển khoản ngân hàng tự động.** Admin chuyển khoản ngoài hệ thống rồi nhập mã tham chiếu; không tự đánh dấu `PAID` khi chưa có xác nhận.

### Giỏ hàng nhiều gian hàng

- `src/features/marketplace/cart.ts`: giỏ hàng nhóm nhiều Seller (tối đa 10 sản phẩm/lượt), tính tổng theo giá backend, xác minh shop và quyền, khóa kho, tạo từng đơn con và cập nhật tiền trong **một MongoDB transaction** (all-or-nothing), idempotency key riêng cho nhóm.
- `src/trpc/routers/marketplace-cart.router.ts`: checkout và lịch sử nhóm đơn.
- `src/lib/market-cart-client.ts`, `src/app/cart/page.tsx`, `src/app/cart/layout.tsx`: giỏ hàng lưu ở trình duyệt, responsive, điều hướng tới lịch sử đơn sau thanh toán.
- Nút “Thêm vào giỏ” trong trang sản phẩm, link giỏ ở phần header.

### API ShopClone7 — chỉ Admin, đặt mua fail-closed

- `src/features/marketplace/supplier-purchase.ts`: mapping SKU nguồn, lịch sử lần gọi (`PREPARED`, `SENDING`, `UNKNOWN`, `CONFIRMED`, `DELIVERED`, `REJECTED`), kiểm tra lại giá/tồn trước mua; gọi `POST /api/buy_product` theo contract ShopClone7; mã hóa tài nguyên nhận về; không tự gọi lại khi kết quả bên ngoài chưa rõ.
- `src/trpc/routers/marketplace-admin-api.router.ts`: Admin quản lý nguồn API, nhập sản phẩm về shop chính thức ban đầu ở `PAUSED`, bật/tắt giá bán, đồng bộ nguồn, xem các đơn cần đối soát và cập nhật kết quả sau xác minh thủ công.
- `src/app/adminPanel/marketplace/suppliers/page.tsx`: UI quản lý kết nối, nhập sản phẩm, theo dõi mua hàng qua API và đối soát.
- **Mặc định không phát sinh giao dịch nhà cung cấp thật:** `MARKETPLACE_ENABLE_LIVE_API_PURCHASES=false`.
- Không cấp các procedure này cho Seller. Seller input chỉ nhận enum `INSTANT_STOCK`, `MANUAL`.
- **Cảnh báo:** ShopClone7 không cung cấp idempotency key cho endpoint mua hàng; các attempt `SENDING` / `UNKNOWN` phải được đối soát với nhà cung cấp trước khi Admin quyết định tiếp tục. Chưa test thực tế với API live.

### Worker vận hành / khôi phục lỗi

- `src/app/api/internal/marketplace/process/route.ts`: HTTP POST dành cho scheduler nội bộ, `Authorization: Bearer MARKETPLACE_WORKER_TOKEN` (token >=32 ký tự), giới hạn số đơn mỗi lượt. Tự quyết toán đơn đã giao qua thời hạn kiểm tra, hủy đơn manual quá hạn, khôi phục các giao hàng dở dang, xử lý các đơn supplier đủ điều kiện.
- `src/features/marketplace/recovery.ts`: khôi phục đơn chưa hoàn tất sau crash mà không gửi lại yêu cầu mua từ supplier.
- `src/trpc/routers/marketplace.router.ts`: khách xác nhận đã nhận hàng để quyết toán sớm, khiếu nại theo thời gian kiểm tra cấu hình, dữ liệu chi tiết đơn.
- Tác vụ này **không tự lập lịch**; phải đăng ký chạy bằng scheduler server riêng. Không dùng trang cron công khai hoặc mở token cho client.

### Uy tín, đánh giá và báo cáo

- `src/features/marketplace/trust-models.ts`, `src/trpc/routers/marketplace-trust.router.ts`: chỉ buyer của đơn `COMPLETED` được đánh giá 1 lần/đơn, công khai review theo shop; cho phép báo cáo sản phẩm/shop; Admin xem và kiểm soát sản phẩm vi phạm (không duyệt từng bài đăng).
- `src/app/adminPanel/marketplace/reports/page.tsx`: trang xử lý báo cáo.
- `src/app/shop/[slug]/page.tsx`: xem đánh giá và báo cáo.
- `src/app/customer/orders/[id]/page.tsx`: nhận hàng, xác nhận/đánh giá, khiếu nại.

### Seller và kho hàng

- `src/trpc/routers/marketplace-seller-products.router.ts`: tự sửa sản phẩm đã đăng, giới hạn tạo/sửa; tạo hàng kho với HMAC fingerprint nhằm tránh Seller nhập lại cùng key/tài nguyên; giao thủ công ghi dữ liệu mã hóa và có recovery, không được sửa đơn đã giao.
- `src/app/seller/products/page.tsx` bổ sung giao diện sửa sản phẩm, Seller Dashboard có liên kết tài chính.

### Tích hợp

- Đăng ký router tại `src/trpc/routers/_app.ts`.
- Thêm mục Admin tài chính và báo cáo tại `src/components/admin/admin-menu-config.ts`.
- `scripts/marketplace-create-indexes.ts`: xây unique index cho mô hình tiền/sản phẩm/supplier.
- `scripts/marketplace-static-smoke.cjs`: kiểm tra offline một phần cấu trúc và ranh giới quyền (không phải integration test).

## 3. Cấu hình môi trường cần thêm

Sao chép các biến tại `.env.example` vào **secrets server**; không đưa khóa vào client hoặc git:

```bash
# Khóa mã hóa: cấu hình theo quy tắc sẵn có của VNHost, KHÔNG dùng giá trị ví dụ .env.example
ENCRYPTION_KEY=<production-secret>
MARKETPLACE_STOCK_HASH_SECRET=<random-secret>
MARKETPLACE_API_ALLOWED_HOSTS=supplier1.example.com,supplier2.example.com
MARKETPLACE_WORKER_TOKEN=<random-secret-at-least-32-chars>
# GIỮ false khi chưa kiểm thử riêng API và số dư nhà cung cấp
MARKETPLACE_ENABLE_LIVE_API_PURCHASES=false
```

Chỉ triển khai với **MongoDB replica set có transactions**, kể cả môi trường thử nghiệm. Một máy MongoDB standalone không đáp ứng yêu cầu cho cart checkout/finance payout.

### Chạy thử (sau khi cài đủ dependencies)

```bash
npm ci
npm run build
node scripts/marketplace-static-smoke.cjs
# Đảm bảo MONGODB_URI trỏ đến môi trường TEST replica set
npx tsx scripts/marketplace-create-indexes.ts
npm run dev
```

Kiểm tra cấu hình `tsx` theo `package.json`; nếu chưa cài CLI `tsx`, hãy chạy script TypeScript qua trình chạy phù hợp trong môi trường của bạn. **Không tạo index trực tiếp trên database production nếu chưa rà soát dữ liệu trùng.**

Scheduler (được quản lý nội bộ): gửi POST `https://your-domain.example/api/internal/marketplace/process` cùng `Authorization: Bearer <TOKEN>`; thử trên staging trước, dùng một worker hoặc cơ chế khóa để tránh tải lặp.

## 4. Kiểm tra đã thực hiện được trong môi trường tạo file

- TypeScript compiler API: **parse cú pháp của 857 file TS/TSX; 0 lỗi parse** (không phải typecheck).
- `node scripts/marketplace-static-smoke.cjs`: PASS, kiểm tra file/route, phân quyền API phía route, khóa worker và cờ bật mua API.
- **Chưa thể `npm ci` thành công** trong môi trường này, thiếu thư viện hoàn chỉnh và không có đủ điều kiện kết nối/khởi tạo MongoDB replica set. Do đó **CHƯA CÓ KẾT QUẢ build Next.js/TypeScript typecheck, e2e, load test hoặc test tiền thật.**

## 5. Công việc bắt buộc trước khi đưa lên production

1. Cài dependency đầy đủ và sửa **mọi lỗi `npm run build`, `tsc --noEmit`, lint** trong môi trường staging.
2. Test MongoDB transaction thật: 2 khách mua đồng thời cùng 1 tài nguyên; checkout nhiều Seller thất bại giữa chừng; idempotency khi gửi yêu cầu lặp.
3. Test sổ cái ví: giữ/tiêu tiền, refund, giải ngân, số dư Seller, rút tiền, concurrent payout, đối soát với tổng wallet/escrow.
4. Test cron worker và recovery trong các trường hợp mất kết nối/chết tiến trình ngay trước/sau DB commit.
5. Test Supplier API với **nhà cung cấp thử nghiệm**, schema phản hồi thực tế, nguồn hết tiền/giá tăng/thiếu hàng/timeout/partial delivery. Chỉ bật live API sau khi cơ chế đối soát với nhà cung cấp đã được kiểm thử.
6. Review an ninh: IDOR Buyer/Seller/Admin, API allowlist/SSRF/DNS rebinding, encryption/key rotation, thông tin tài khoản trong log, rate limits, XSS, double-submit.
7. Chạy thử UI responsive tại 320/375/390/768/1024/1440/1920px, tất cả hành động giao hàng, đăng ký Seller và Admin.
8. Test hồi quy các module cũ: mã nguồn, cronjob, tên miền, proxy, VPS, hosting, logo, website, nạp tiền, ticket, affiliate.
9. Đối soát và sao lưu database, phương án rollback, audit log và chính sách tranh chấp/rút tiền cho Seller.

## 6. Các hạn chế đã biết / chưa được xem là hoàn thiện production

- Chưa có **kiểm thử e2e & build thực tế**; các chức năng chưa được xác nhận chạy trọn vẹn trong môi trường triển khai.
- Chưa có **chuyển khoản ngân hàng tự động** (cố ý giữ bước Admin xác nhận).
- Chưa triển khai **hoàn tiền từng phần**, giao hàng từng phần, kho kiểm toán nâng cao, tính thuế/phí pháp lý; đơn nhiều Seller đang tách thành các đơn con riêng.
- Chưa có **provider webhook/idempotency** từ ShopClone7; mua API bật OFF và đơn không rõ kết quả phải Admin đối soát.
- Chưa hoàn thiện toàn bộ chính sách chống gian lận ở quy mô lớn (scoring Seller, lọc nội dung đa ngôn ngữ/hình ảnh, hệ thống bằng chứng/khiếu nại nâng cao).
- Dữ liệu gian hàng chính thức hiện phụ thuộc tài khoản Admin dùng làm chủ shop, mô hình `ownerId` unique; dùng tài khoản vận hành chuyên biệt đã xác nhận để tránh trùng với shop Seller.
- Chưa có kiểm thử sự tương thích của toàn bộ component với mobile, trình duyệt thực tế hay cơ chế gửi notification đến Seller lúc offline.

**Kết luận:** Phase 2 mở rộng mã nguồn đáng kể và tạo các luồng chức năng còn thiếu, nhưng **không được coi là hoàn thành production** nếu chưa thực hiện các bước kiểm thử bắt buộc. Giữ `MARKETPLACE_ENABLE_LIVE_API_PURCHASES=false` cho tới khi xác nhận toàn bộ chuỗi giao dịch.

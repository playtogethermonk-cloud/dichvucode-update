# VNHost Marketplace — Native UI & Admin Switches

## Bản cập nhật

Cơ sở mã nguồn: `vnhost_marketplace_full_live_multiadmin_api.zip`.

### 1. Đồng bộ giao diện VNHost gốc

- Loại bỏ hoàn toàn component `PublicMarketShell` với header/footer/màu thương hiệu riêng.
- Các tuyến công khai `/`, `/marketplace`, `/shops`, `/shop/[slug]` dùng `VnhostPublicShell`, tái sử dụng **chính `LandingPage` gốc** cho header, navbar và footer.
- Trang `/dashboard`, giỏ hàng, lịch sử mua, Seller Center tiếp tục dùng `AppSidebar`/`DashboardHeader`/theme của VNHost.
- Chuẩn hóa các màu gắn cứng trong những trang Marketplace sang `primary`, `background`, `card`, `muted`, `border`, `foreground` của theme gốc.
- Không hiển thị sản phẩm, điểm đánh giá, số dư hay số đơn giả. Danh mục và sản phẩm chợ lấy từ MongoDB; có loading, lỗi và trạng thái không có dữ liệu.
- Bố cục responsive cho các lưới sản phẩm, form, danh sách shop; chưa kiểm tra bằng trình duyệt với kích thước cụ thể.

### 2. Menu đúng yêu cầu

Sidebar VNHost, nhóm **Tài nguyên MMO** chỉ có ba mục theo thứ tự:

1. `Mua tài nguyên` → `/marketplace` — sản phẩm của gian hàng chính thức (SYSTEM).
2. `Khám phá gian hàng` → `/shops` — các gian hàng Seller và sản phẩm Seller.
3. `Lịch sử mua` → `/customer/orders` — mọi đơn đã mua.

Đã bỏ hoàn toàn mục cha `Người bán` và mục con `Đăng ký Seller` trong sidebar. Lối vào Seller nằm tại dropdown tài khoản hiện tại của VNHost; có CTA theo trạng thái trong Dashboard và tại trang khám phá gian hàng. Seller đã nộp hồ sơ có thể theo dõi tiếp dù Admin tắt nhận hồ sơ mới.

Các nhóm Mã nguồn, Tên miền, Cronjob, Hosting, VPS, Proxy, Logo, Website cùng submenu/URL gốc được giữ nguyên.

### 3. Trang Admin Cài đặt Marketplace

Đường dẫn: `/adminPanel/marketplace/settings`. Cấu hình nằm trong `MarketplaceSettings` của MongoDB (không phải `.env`):

- `marketplaceEnabled`: bật/tắt tiếp nhận đơn mới trên toàn sàn.
- `officialSalesEnabled`: bật/tắt sản phẩm chính thức VNHost.
- `sellerDiscoveryEnabled`: bật/tắt danh sách và trang công khai Seller.
- `sellerSalesEnabled`: bật/tắt tiếp nhận đơn hàng Seller mới.
- `sellerRegistrationEnabled`: bật/tắt nộp hồ sơ Seller mới.
- `adminApiPurchasesEnabled`: bật/tắt mua sản phẩm API Official trong các checkout mới.
- `showPurchaseHistoryMenu`: chỉ ẩn/hiện liên kết lịch sử trong sidebar, không khóa URL dữ liệu mua cũ.

Các công tắc sử dụng `Switch`/`Card`/`Button` của VNHost. Mỗi lần thay đổi lưu vào `MarketplaceSettingsAudit` với Admin ID và giá trị trước/sau bằng transaction MongoDB. **Mặc định các công tắc bật** để không vô tình vô hiệu hóa các kênh của phiên bản trước. Admin có thể tắt Official và giữ Seller hoạt động.

### 4. Kiểm soát backend

- Checkout giỏ hàng hoặc mua một sản phẩm đều thực hiện kiểm tra công tắc trong chính transaction MongoDB trước thao tác ví, kho và đơn hàng.
- Trường hợp ngừng bán: không nhận đơn mới của kênh bị tắt, kể cả gọi tRPC trực tiếp.
- Mua API chỉ dành cho sản phẩm thuộc gian hàng hệ thống, ngoài các bảo vệ Admin/API Key có sẵn.
- Nộp hồ sơ Seller mới bị từ chối nếu Admin tắt đăng ký; hồ sơ đã gửi và xét duyệt cũ vẫn hoạt động.
- Các tuyến xem đơn cũ, tài nguyên đã giao, khiếu nại, giao đơn tồn, xử lý hoàn tiền/quyết toán **không bị chặn bởi công tắc giao diện**.
- Kết quả tìm kiếm, trang chi tiết và sitemap tuân theo cấu hình kênh đang công khai.
- Shop Seller cũ thiếu `ownerType` vẫn được xem là Seller (khác `SYSTEM`).

### 5. Những gì giữ nguyên

- SEO Admin `/adminPanel/seo`, `getPageSeo("home")`, các khóa SEO của dịch vụ cũ; SEO Marketplace mới cũng giữ.
- Đăng ký Seller cần Admin duyệt **hồ sơ**, không duyệt từng sản phẩm.
- Seller chỉ có giao ngay hoặc giao thủ công; **không có quyền kết nối hoặc mua API**.
- Admin có thể có nhiều tài khoản, gian hàng Official thuộc SYSTEM.
- Các dịch vụ cũ, thông tin `.env` production, worker/cron và tài chính Marketplace không bị cố ý thay đổi.

## Kết quả kiểm tra offline

- `npm run test:marketplace`: **33/33 PASS**, bao gồm kiểm tra chính sách ẩn/hiện, SEO, menu, API và quyền truy cập.
- Quét cú pháp TypeScript/TSX: **877 tệp, 0 lỗi cú pháp**.
- `npm run build`: **chưa thành công**, thiếu gói `next` do npm dependencies không cài được trong môi trường thực hiện (`next: not found`).
- `npm run typecheck`: chưa thể kết luận vì không tải được đầy đủ `@types` khi cài npm.
- **Chưa chạy kiểm thử end-to-end** với MongoDB replica set, ví tiền, ShopClone7 thật hoặc trình duyệt trên điện thoại.

## Kiểm thử trên server của bạn

Sao lưu dữ liệu và chạy trong môi trường staging trước khi áp dụng vào production:

```bash
npm ci
npm run test:marketplace
npm run typecheck
npm run build
npm run db:preflight:marketplace
npm start
```

Kiểm tra trên màn hình 320, 375, 390, 768, 1024, 1440px cả light/dark mode. Trong Admin:

1. Tắt bán Official, giữ Seller và khám phá Seller: menu Mua tài nguyên biến mất; `/shops` vẫn hoạt động, mua từ Official bị chặn ở backend.
2. Bật Official, tắt Seller Sales: xem gian hàng vẫn được nếu bật Discovery, nhưng không thanh toán được đơn Seller mới.
3. Tắt Marketplace toàn bộ: đơn cũ, lịch sử, giao hàng, khiếu nại và quyết toán vẫn hoạt động; dịch vụ Hosting/VPS/Proxy/Domain/Cronjob/Mã nguồn không thay đổi.
4. Tắt nhận hồ sơ Seller: người mới không nộp được, hồ sơ cũ vẫn xem và Admin vẫn duyệt được.
5. Tắt API Admin: Checkout mới đối với mặt hàng API bị chặn, đơn API đã thanh toán phải được worker xử lý/đối soát tiếp.
6. Thay đổi công tắc liên tiếp bởi nhiều Admin; kiểm tra audit log và refresh trên các trang/instance.
7. Kiểm tra SEO Admin, menu dropdown người dùng và những submenu dịch vụ gốc.

**Cảnh báo vận hành:** Marketplace checkout và cập nhật cấu hình có audit dùng MongoDB transactions. MongoDB phải chạy replica set. ZIP chứa `.env` production từ bản được cung cấp trước; giữ riêng tư và không đưa vào kho Git công khai.

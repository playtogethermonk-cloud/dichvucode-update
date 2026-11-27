# VNHost Marketplace — Native UI / UX Redesign (code-first)

**Nguồn:** `vnhost_marketplace_ads_premium_analytics_risk_codefirst.zip`, đối chiếu `vnhost.zip` gốc.  
**Phạm vi:** refactor giao diện và điều hướng; không viết lại thanh toán, rút tiền, API ShopClone7 hoặc các dịch vụ cũ.  
**Hình thức bàn giao:** nguyên bộ mã nguồn ZIP; khách hàng tự chạy build, gửi lỗi để sửa ở lượt sau.

## 1. Trang chủ `/`

- Khôi phục trang VNHost gốc với `LandingPage`, dữ liệu `getLandingStats`, `getCachedSiteNotifications`, `getServicesMaintenance`, `getCachedGeneralSettings`, và `isSetupComplete` redirect /setup.
- Khôi phục SEO `getPageSeo('home')` và fallback tiêu đề/mô tả của hệ thống VNHost, không dùng thương hiệu riêng "Marketplace" làm homepage.
- Giữ header/navbar/footer gốc; chỉ thêm khu vực **Tài nguyên MMO** như một dịch vụ dưới phần danh mục dịch vụ, sử dụng token theme và component gốc.
- Khu vực MMO chỉ xuất hiện khi Admin bật kênh Official hoặc Seller. Link tương ứng tự ẩn theo trạng thái từng kênh; không có sản phẩm/giá/thống kê giả.
- Gỡ các đánh giá khách hàng có tên và số sao gắn cứng từ landing cũ (không có nguồn xác minh giao dịch); gỡ chỉ số "99% giao tự động" gắn cứng. Các số còn hiển thị lấy từ `getLandingStats()` DB và không cộng thêm dấu `+`.

## 2. Dashboard `/dashboard`

- Khôi phục `DashboardShell.tsx` **của VNHost gốc**, gồm AppSidebar, DashboardHeader, thông báo, stats, BalanceChart, QuickAccess, RecentOrders, RecentActivity.
- Thêm `DashboardMarketplaceSection` như một khu vực **phụ phía dưới**: chỉ truy cập kênh bán đang bật, đơn MMO thực tế gần đây và CTA theo hồ sơ Seller.
- Loại bỏ đồ thị nhỏ dùng chuỗi số giả cố định trên bốn StatCard; khi không có dữ liệu xu hướng sẽ ghi đúng "Không có dữ liệu xu hướng". Số dư, giao dịch và dịch vụ VNHost gốc vẫn dùng nguồn số liệu thật.
- Không đặt một catalog 24 sản phẩm vào giữa các nội dung tài chính/dịch vụ VNHost của trang Dashboard.

## 3. Menu khách hàng và buyer UX

- Sidebar gốc giữ **Tài nguyên MMO** với 3 mục theo đúng thứ tự: **Mua tài nguyên → Khám phá gian hàng → Lịch sử mua**. Công tắc Admin vẫn quyết định ẩn/hiện từng mục.
- Không tạo lại menu **Người bán**; liên kết Seller trong dropdown tài khoản VNHost gốc vẫn giữ nguyên. CTA trong Dashboard và cuối trang Khám phá gian hàng tùy trạng thái mở đăng ký.
- `/marketplace`: catalog Official hiện có tiếp tục dùng giao diện VNHost và chức năng lọc danh mục/giá/giao hàng/sắp xếp; không thay backend checkout.
- `/shops`: thêm hai tab nội dung **Gian hàng** và **Sản phẩm Seller**, tìm kiếm tên hoặc danh mục shop trên MongoDB (có giới hạn 80 ký tự, tìm tối đa 60 kết quả), loading/error/empty state, CTA mở shop ở cuối trang.
- `/shop/[slug]`: trang shop mới theo Card, Badge, Button VNHost; tách giới thiệu shop, sản phẩm, combo, đánh giá xác minh và báo cáo; bổ sung breadcrumb và trạng thái nghỉ bán.
- `/marketplace/product/[slug]`: bổ sung breadcrumb theo kênh Official/Seller, giữ khung 2 cột trên desktop và 1 cột mobile, không sửa checkout.
- `/customer/orders`: tìm kiếm theo mã đơn/tên sản phẩm/shop, lọc **VNHost / Seller** và trạng thái, có trạng thái trống, loading, lỗi, card responsive.
- API `marketplace.myOrders` truy vấn thêm nhãn nguồn gian hàng dựa trên `storeId`, không phụ thuộc sản phẩm đã ngừng bán. Đơn cũ vẫn hiển thị dù shop bị tạm ngừng.

## 4. Seller Center

- Bổ sung `SellerWorkspaceNavigation` **bên trong MarketAppFrame** (vẫn sử dụng AppSidebar và DashboardHeader VNHost gốc); phân thành 6 nhóm:
  1. Tổng quan
  2. Sản phẩm & Kho
  3. Đơn & Bảo hành
  4. Marketing
  5. Tài chính
  6. Phân tích
- Không xóa hoặc đổi route Seller cũ: sản phẩm, kho, combo, công cụ, đơn, bảo hành, yêu cầu báo giá, rủi ro, quảng bá/Premium, voucher, tài chính và Analytics.
- `/seller/dashboard` ưu tiên danh sách đơn **chờ Seller giao** và các nút hành động trước thống kê; các số lấy từ đơn/sản phẩm đã tải trong hệ thống; giải thích rõ doanh số đã giao **chưa phải tiền rút**.
- Tài khoản chưa có gian hàng hoặc bị dừng bán có thông báo/hành động phù hợp; không trao quyền API ShopClone7 cho Seller.

## 5. Admin Marketplace

- Giữ AdminShell VNHost và gom sidebar theo 5 nhóm nghiệp vụ:
  1. Tổng quan
  2. Hàng hóa & Seller
  3. Tài chính
  4. Marketing
  5. Cài đặt & An toàn
- Thêm route `/adminPanel/marketplace` để vào tổng quan với số đơn thật 30 ngày và liên kết các tác vụ.
- Thêm `AdminMarketplaceNavigation` trong trang Admin Marketplace; không tạo navbar/site header mới.
- Các URL cũ `/adminPanel/marketplace/settings`, `features`, `seller-applications`, `suppliers`, `orders`, `finance`, `reports`, `risk`, `analytics`, `promotions`, `flash` đều tiếp tục hoạt động.
- Quy trình Seller rút tiền **Admin duyệt/chuyển thủ công**, quảng cáo/Premium Admin xác nhận thanh toán, API ShopClone7 chỉ Admin — không thay đổi.

## 6. File thay đổi

12 file sửa:

- `src/app/page.tsx`
- `src/app/dashboard/DashboardShell.tsx`
- `src/app/seller/layout.tsx`
- `src/app/seller/dashboard/page.tsx`
- `src/app/shops/page.tsx`
- `src/app/shop/[slug]/page.tsx`
- `src/app/marketplace/product/[slug]/page.tsx`
- `src/app/customer/orders/page.tsx`
- `src/trpc/routers/marketplace.router.ts`
- `src/components/landing/LandingPage.tsx`
- `src/components/dashboard/stat-card.tsx`
- `src/components/admin/admin-menu-config.ts`

5 file code mới:

- `src/components/marketplace/dashboard-market-section.tsx`
- `src/components/marketplace/seller-workspace-nav.tsx`
- `src/components/marketplace/admin-market-nav.tsx`
- `src/app/adminPanel/marketplace/layout.tsx`
- `src/app/adminPanel/marketplace/page.tsx`

## 7. Bảo toàn những phần cũ

- Menu cha/con và URL gốc của Mã nguồn, Hosting, VPS, Proxy, Tên miền, Cronjob, Logo và Website.
- SEO Admin, thiết lập site, logo/màu/typography/dark mode.
- API Supplier ShopClone7 Admin-only, hệ thống seller/CTV, trạng thái đơn, worker, ví, escrow, bảo hành, giao hàng, chat ảnh/Drive, hoàn tiền, rút tiền Admin thủ công, Premium, Flash Sale và Analytics.
- Cấu hình bật/tắt Marketplace trong MongoDB, không chỉnh `.env` để ẩn/hiện menu.

## 8. Mức độ kiểm tra và lưu ý

- Đã chạy **kiểm tra cú pháp TypeScript parser** trên **927 file TS/TSX: 0 parse errors**. Đây **không phải** full typecheck, build hoặc kiểm thử end-to-end.
- **Chưa chạy** `npm run build`, `npm run typecheck`, test nghiệp vụ hoặc kiểm thử UX trình duyệt vì người dùng yêu cầu ưu tiên viết mã trước, tự build và gửi log sau.
- Cần xem UI tại các kích thước 320 / 375 / 390 / 768 / 1024 / desktop và 2 theme, đặc biệt các trang `/`, `/dashboard`, `/marketplace`, `/shops`, `/customer/orders`, `/seller/dashboard`, `/adminPanel/marketplace`.
- Với quyền user/Admin được cấu hình đầy đủ, kiểm tra chức năng bật/tắt Official và Seller ở Admin, và tính nguyên vẹn lịch sử mua cũ.
- Tại server: `npm ci && npm run typecheck && npm run build`. Gửi lại log nếu có lỗi. Không deploy đè production đang vận hành khi chưa build/kiểm thử thành công.
- **BẢO MẬT:** ZIP kế thừa `.env` production từ các bản trước, có thể chứa bí mật. Không công khai ZIP, không commit `.env` lên Git; rà soát/rotate secret nếu bị lộ.

**Kết luận:** Đây là bản refactor native VNHost UI theo yêu cầu đã chốt, tập trung phục hồi layout/home/dashboard và thống nhất Seller/Buyer/Admin. Chưa được xác nhận production-ready.

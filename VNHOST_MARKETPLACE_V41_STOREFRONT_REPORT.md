# VNHost Marketplace 4.1 — Storefront & Seller Profile UX

Bản cập nhật **code-first** triển khai trên `vnhost_marketplace_v4_codefirst_all8.zip`. Giữ layout, header/navbar/footer, theme, menu, SEO và dịch vụ VNHost; không tạo một giao diện Marketplace độc lập.

## 1. Storefront công khai `/shop/[slug]`

- Trang shop được bố trí lại bằng `Card`, `Button`, `Badge`, `Avatar` và token giao diện VNHost: banner co giãn (mobile 176px; desktop 256–288px), logo, tên/slug, cấp Seller (Premium từ gói còn hạn), trạng thái vừa hoạt động dựa trên `User.lastSeen` và trạng thái tạm nghỉ bán.
- Nút theo dõi, chia sẻ URL và nhắn tin trước mua. Nhắn tin trước mua chỉ là văn bản; chat đơn hàng vẫn hỗ trợ **chỉ ảnh**, video qua liên kết Drive theo chính sách hiện có.
- Chỉ số thật: số sản phẩm đang bán, số đơn `COMPLETED`, follower, số đánh giá/điểm trung bình và thời gian giao **MANUAL** trung bình. Nếu ít hơn 3 đơn giao thủ công hợp lệ: “Chưa đủ dữ liệu”. Không có đánh giá/uy tín giả.
- Thông báo Seller cấu hình; khung giờ hỗ trợ + múi giờ; chính sách và FAQ Seller tạo. Không có block hứa hẹn “24/7”, “Hoàn tiền 100%” hoặc testimonial mẫu.
- Coupon từ `MarketVoucher`, chỉ trả những mã đang kích hoạt, trong thời hạn và còn số lượt; nút sao chép mã. Giá thực tế và voucher luôn được kiểm tra lại ở checkout backend.
- Tab **Sản phẩm / Đánh giá / Chính sách & FAQ**. Bộ lọc trên máy chủ theo tìm kiếm, danh mục, khoảng giá, hình thức giao, còn hàng, có bảo hành; sắp xếp mới nhất/giá/bán chạy/đánh giá cao. Bán chạy, đánh giá cao tính trên tập kết quả đủ điều kiện trước khi phân trang (tối đa 6.000 candidates; chính sách Seller tối đa 5.000 sản phẩm).
- Card sản phẩm dùng ảnh thật khi có `imageUrl`, tên, danh mục, giá, rating/số đánh giá, số đã bán, bảo hành theo sản phẩm, tình trạng còn hàng và hình thức giao. Không viết cứng bảo hành 7 ngày.
- **Sản phẩm nổi bật/ghim** tối đa 8; **bộ sưu tập** tối đa 6, mỗi bộ tối đa 20 sản phẩm. Bộ lọc bộ sưu tập dựa trên dữ liệu Seller lưu và kiểm tra quyền sở hữu.
- Khi đổi slug, state bộ lọc, tab, theo dõi, tìm kiếm được reset; query keys theo slug. API dùng `loggedProcedure`, không yêu cầu session đăng nhập để xem shop.

## 2. Seller Panel

- Trang mới `/seller/storefront`: 5 tab Thông tin & ảnh, Thông báo & giờ hỗ trợ, Chính sách & FAQ, Ghim & bộ sưu tập, Xem trước. Form thay đổi công khai chỉ sau khi Seller nhấn **Lưu & công khai**.
- Upload logo/banner PNG, JPEG hoặc WebP tối đa 4 MB qua `/api/marketplace/store-media` (phải đăng nhập, là **chủ shop đang ACTIVE**, kiểm tra chữ ký file, giới hạn tốc độ, dùng storage VNHost sẵn có). Preview ảnh được tạo trong browser, `URL.revokeObjectURL` khi hủy/đổi file. Ảnh chưa lưu không được tự upload; ảnh đã upload nhưng lưu profile thất bại có thể còn orphan, cần cleanup trong tương lai.
- Backend validate độ dài, cấu trúc, danh sách FAQ <= 12, chính sách <= 8, khung giờ <= 14, múi giờ `Intl`, bộ sưu tập/featured IDs phải thuộc các sản phẩm ACTIVE của Seller. Seller onboarding chấp nhận thông báo và múi giờ ban đầu; các cấu hình còn lại chỉnh sau khi hồ sơ được duyệt.
- `/seller/reviews`: Seller đọc review thực và trả lời công khai tối đa một phản hồi/review.
- `/seller/messages`: inbox tin nhắn hỏi shop; `/customer/marketplace/messages`: Buyer hỏi shop trước khi mua (text-only), sử dụng quyền riêng và dữ liệu thật.

## 3. Review / Buyer profile / Admin moderation

- Review đã được người mua xác minh bằng đơn hàng từ hệ thống sẵn có; thêm thông tin tên/avatar/ảnh bìa công khai, giờ tạo, phản hồi Seller; có trang `/u/[username]` và hover preview (trên mobile có liên kết mở profile).
- Buyer điều chỉnh public review identity tại `/customer/marketplace/review-privacy` (`NAME` hoặc `ANONYMOUS`) và có ảnh bìa công khai tùy chọn. Khi ẩn danh, API review và trang `/u/...` không trả profile; không lộ email/địa chỉ/đơn/số dư. Review cũ cũng theo lựa chọn bảo mật hiện hành.
- Rating shop và phân bổ 1–5 sao được tổng hợp trực tiếp toàn bộ review không ẩn, *không* lấy 30 review đầu để giả định là tỷ lệ toàn sàn.
- Buyer có thể báo cáo review; Admin xử lý các báo cáo tại `/adminPanel/marketplace/review-flags` để ẩn review hoặc bỏ báo cáo. Tài khoản Seller có thể trả lời review của shop mình.
- Trang chi tiết sản phẩm dùng chung component đánh giá profile thật và liên kết về shop.

## 4. Dữ liệu, checkout và tương thích

- Mở rộng `MarketplaceStore` thêm `logoUrl`, `bannerUrl`, `announcement`, `supportTimezone`, `supportSchedule`, `policies`, `faqs`, `featuredProductIds`, `collections`, `policyVersion`.
- Mở rộng `MarketplaceProduct` thêm `imageUrl`; `MarketplaceReview` thêm Seller reply; `User` thêm `reviewPrivacy`, `publicCoverUrl`; thêm model báo cáo review và tin nhắn shop.
- `MarketOrder` lưu `storePolicyVersion` và snapshot `storePolicySnapshot` trong **cùng transaction checkout**. Seller sửa chính sách sau khi mua không thay nội dung chính sách trong đơn cũ.
- New router `marketplaceStorefront` đăng ký trong tRPC root; public profiles/products/reviews/vouchers trả dữ liệu với các trường cần thiết. Kiến trúc hiện tại dựa trên tRPC, **không có OpenAPI mới được phát hành** trong đợt này.
- Scripts tạo MongoDB index bao gồm `MarketStoreThread` và `MarketReviewFlag`.
- Không thay đổi chính sách: chỉ Admin quản lý ShopClone7 API; Seller không dùng API; rút tiền Seller chỉ Admin xử lý/chuyển thủ công; chat đơn chỉ upload ảnh và Drive link cho video; không thêm sản phẩm/doanh thu demo; giữ menu Mua tài nguyên → Khám phá gian hàng → Lịch sử mua.

## 5. Những gì chưa nghiệm thu/chưa triển khai đầy đủ

- **Không chạy** `npm ci`, `npm run typecheck`, `npm run build`, kiểm thử nghiệp vụ/transaction, E2E hay kiểm thử trình duyệt — theo quy trình code-first của người dùng. Có thực hiện kiểm tra cú pháp TypeScript AST nhẹ và kiểm tra ZIP.
- Chưa tích hợp antivirus/re-encode/sanitization chuyên sâu cho ảnh banner/logo; lưu trữ sản phẩm cần cấu hình storage public URL hợp lệ. Cần kiểm thử chống XSS, kiểm tra nội dung và tải lên thực tế trên server staging.
- Bộ sưu tập và chọn sản phẩm ghim qua editor hiện liệt kê **40 sản phẩm gần nhất** của Seller; dữ liệu đã chọn ngoài 40 vẫn được lưu/hiển thị, nhưng cần cải tiến tìm kiếm toàn bộ SKU để quản lý shop rất lớn.
- Thời gian giao trung bình chỉ tính mẫu giao thủ công hợp lệ. Trạng thái “Vừa hoạt động” suy ra từ `lastSeen` < 10 phút, **không phải bảo đảm Seller đang online và sẽ trả lời ngay**.
- Tin nhắn hỏi shop trước mua là text-only với refresh định kỳ, không phải realtime Socket.IO hoặc attachment. Chat của đơn mua giữ cơ chế riêng hiện có.
- Để xử lý báo cáo đánh giá theo chính sách lớn hơn, cần bổ sung quy trình kháng nghị review và thống kê tỷ lệ moderation theo chu kỳ.
- Chưa xuất OpenAPI riêng vì dự án dùng tRPC làm API chính.

## 6. Danh mục tệp

12 tệp mã mới, 20 tệp chỉnh sửa. Không xóa tệp gốc. Mã nguồn mới quan trọng gồm:

- `src/trpc/routers/marketplace-storefront.router.ts`
- `src/features/marketplace/storefront-messages.ts`
- `src/app/api/marketplace/store-media/route.ts`
- `src/app/seller/storefront/page.tsx`
- `src/app/seller/reviews/page.tsx`, `src/app/seller/messages/page.tsx`
- `src/app/customer/marketplace/messages/page.tsx`, `src/app/customer/marketplace/review-privacy/page.tsx`
- `src/app/u/[username]/page.tsx`, `src/app/u/layout.tsx`
- `src/app/adminPanel/marketplace/review-flags/page.tsx`
- `src/components/marketplace/product-reviews.tsx`

## 7. Bước triển khai sau khi bạn tự build

```bash
npm ci
npm run typecheck
npm run build
npm run db:preflight:marketplace
npx tsx scripts/marketplace-create-indexes.ts
npm start
```

Khuyến nghị thử trên staging trước: xem shop công khai với/không cookie, cập nhật ảnh/banner, validate policies/FAQ, đồng bộ voucher, đánh giá có người mua ẩn danh, quản trị báo cáo review, quyền Staff/Owner, snapshot chính sách trong đơn, mobile/light/dark.

**Cảnh báo:** ZIP kế thừa `.env` production với các thông tin bảo mật của dự án. Không chia sẻ công khai; sao lưu database trước khi triển khai.

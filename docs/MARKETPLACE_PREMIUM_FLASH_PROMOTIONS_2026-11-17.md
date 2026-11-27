# VNHost Marketplace — Báo cáo bản cập nhật quảng bá, Premium, Flash Sale, combo và rủi ro

Ngày biên soạn: 17/11/2026. Bản nền: `vnhost_marketplace_manual_withdraw_image_drive_finance_update.zip`.

## Phạm vi đã lập trình trong lần cập nhật này

### 1. Quảng bá Seller — đối soát ngân hàng thủ công, không tự trừ ví

- Thêm `MarketplacePromotionRates` lưu bảng giá theo ngày do Admin đặt trong MongoDB; **không cài giá demo hoặc mặc định**.
- Thêm `MarketplacePromotionRequest` ghi snapshot giá, số ngày, loại SPONSORED_PRODUCT/SELLER_PREMIUM, shop, người yêu cầu, mã giao dịch khai báo, trạng thái và quyết định Admin.
- Seller vào `/seller/promotions` để chọn sản phẩm thật hoặc gói Premium 1–30 ngày, khai mã thanh toán và gửi yêu cầu; có thể hủy khi chưa được duyệt.
- Admin vào `/adminPanel/marketplace/promotions` để đặt bảng giá và **tự đối chiếu giao dịch ngân hàng thực** trước khi ghi nhận đã nhận tiền. Quyết định cần ghi chú và mã tham chiếu ngân hàng; một mã xác nhận không được phê duyệt cho nhiều chiến dịch. Không tự động thanh toán, hoàn tiền, trừ ví hoặc cấp quyền tin cậy giả.
- Đặt vị trí quảng bá riêng trên `/shops`; nhãn **Được tài trợ** hiện rõ, không trộn với xếp hạng sản phẩm tự nhiên. Chỉ hiển thị Seller còn hoạt động và sản phẩm còn hàng với giao kho.
- Gói Seller Premium tăng giới hạn số sản phẩm và combo: **2.000 sản phẩm/30 combo ở shop thường**, **5.000 sản phẩm/100 combo khi Premium còn hiệu lực**. Quyền lợi được xác minh ở backend theo thời hạn thực; tắt nhận đăng ký mới không tước bỏ quyền lợi đã thanh toán chưa hết hạn.
- Có phân trang/tìm kiếm trang quản lý sản phẩm Seller và tìm kiếm sản phẩm đang bán ở các form liên quan; tránh giới hạn cũ chỉ tải một số sản phẩm đầu tiên.
- Công tắc Admin `sellerPromotions` **mặc định tắt**.

### 2. Flash Sale Official VNHost theo hạn mức thật

- Thêm `MarketplaceFlashCampaign`, `MarketplaceFlashBuyerUsage`; Admin vào `/adminPanel/marketplace/flash` để tạo, kích hoạt và tạm dừng chiến dịch theo thời gian, giá giảm, số suất tổng, số suất tối đa mỗi Buyer, ngân sách giảm giá.
- Chỉ hỗ trợ sản phẩm **Official VNHost**, hình thức giao `MANUAL` hoặc `INSTANT_STOCK`; **không mở sản phẩm supplier API** trong luồng Flash Sale.
- Hiển thị các chiến dịch đang có hiệu lực trên `/marketplace/flash-sale`, lấy từ dữ liệu thật, checkout từ ví VNHost qua giỏ hàng có sẵn.
- Checkout kiểm tra lại giá gốc, thời hạn, số lượt, số lượng, ngân sách, tồn kho và tiền; cập nhật bộ đếm và lượt mua mỗi Buyer **trong cùng MongoDB transaction với đơn hàng/ví/kho**. Không cộng dồn voucher/báo giá/combo; khóa idempotency tính cả campaign ID.
- Khi bật chiến dịch mới, các chiến dịch ACTIVE đã qua hạn được chuyển sang PAUSED để không chặn index cho cùng sản phẩm.
- Công tắc `flashSales` **mặc định tắt**.

### 3. Combo Seller có giảm giá thật

- Seller có thể cấu hình combo 2–5 sản phẩm thật cùng gian hàng, giảm 0–20%, giới hạn số lượt, điều kiện hợp lệ và số lượng khả dụng.
- Khi có giảm giá, backend tính **giá giảm trên từng dòng sản phẩm**, ghi đúng vào đơn để tránh sai quyết toán/hoàn tiền, giữ số lượt dùng và bản ghi Buyer trong cùng transaction checkout.
- Mỗi Buyer chỉ dùng ưu đãi của một combo một lần; không cộng dồn voucher, Flash Sale hoặc báo giá. Combo cũ không giảm giá vẫn sử dụng luồng cart trước đó.
- Công tắc `sellerBundles` **mặc định tắt**.

### 4. Cảnh báo rủi ro có giải thích, không tự xử phạt

- Điểm **ưu tiên kiểm tra** 0–100 từ dữ liệu thực trong 30 ngày: đơn quá hạn, khiếu nại, hoàn tiền, báo cáo chưa xử lý. Có danh sách lý do và mức cần xem xét.
- Admin xem tại `/adminPanel/marketplace/risk`. Seller vẫn có quyền giải trình/kháng nghị theo quy trình đang có.
- Điểm này **không phải điểm uy tín hiển thị cho khách**; không tự khóa shop, không trừ số dư hoặc tự kết luận vi phạm.

### 5. Giao diện và nghiệp vụ cũ được bảo toàn

- Giao diện Marketplace nằm trong hệ thống VNHost, dùng component, theme, header/sidebar/footer/SEO của VNHost đã có trong bản nền; không tạo UI thương hiệu riêng.
- Menu MMO vẫn đúng: **Mua tài nguyên → Khám phá gian hàng → Lịch sử mua**. Seller đăng ký qua menu tài khoản, không thêm lại nhóm Người bán ở sidebar Buyer.
- Seller chỉ giao hàng số từ kho hoặc thủ công; **API ShopClone7 chỉ Admin**.
- Rút tiền Seller **chỉ Admin duyệt và tự chuyển khoản thủ công**, khoản rút lớn theo chính sách hai Admin; không có API chuyển khoản tự động.
- Chat **chỉ upload ảnh PNG/JPEG/WebP** theo giới hạn và kiểm tra ClamAV của bản trước, còn video dùng **link Google Drive**; không cho upload video lên VNHost.

## File chính mới hoặc được sửa

- `src/features/marketplace/promotion-models.ts`
- `src/features/marketplace/promotion-policy.mjs`
- `src/features/marketplace/promotion-access.ts`
- `src/trpc/routers/marketplace-promotions.router.ts`
- `src/app/adminPanel/marketplace/promotions/page.tsx`
- `src/app/seller/promotions/page.tsx`
- `src/components/marketplace/sponsored-products.tsx`
- `src/features/marketplace/flash-campaign-models.ts`
- `src/features/marketplace/flash-campaign-policy.mjs`
- `src/trpc/routers/marketplace-flash.router.ts`
- `src/app/adminPanel/marketplace/flash/page.tsx`
- `src/components/marketplace/official-flash-campaigns.tsx`
- `src/features/marketplace/bundle-models.ts`
- `src/trpc/routers/marketplace-bundles.router.ts`
- `src/features/marketplace/cart.ts`
- `src/features/marketplace/risk-signal-policy.mjs`
- `src/trpc/routers/marketplace-risk.router.ts`
- `src/app/adminPanel/marketplace/risk/page.tsx`
- `src/trpc/routers/marketplace-seller-products.router.ts`
- `src/app/seller/products/page.tsx`
- `src/app/seller/bundles/page.tsx`
- `src/app/seller/tools/page.tsx`
- `src/components/admin/admin-menu-config.ts`
- `scripts/marketplace-create-indexes.ts`
- `tests/marketplace-marketing-production.test.mjs`

## Kiểm thử đã chạy

- `npm run test:marketplace`: **118/118 bài test offline đạt**; bao gồm kiểm thử chính sách và kiểm tra cấu trúc mã; không phải test end-to-end MongoDB.
- Trình quét cú pháp TypeScript/TSX: **917 file, 0 lỗi phân tích cú pháp**.
- `npm run build`: **KHÔNG THÀNH CÔNG** vì thiếu dependencies: `next: not found`.
- `npm run typecheck`: **CHƯA XÁC MINH ĐƯỢC**: thiếu React/Next/Mongoose/tRPC/Node types do chưa `npm ci` thành công. Không diễn giải hàng nghìn lỗi thiếu module thành lỗi mã nguồn đã được khắc phục.
- Chưa chạy thử MongoDB replica set thật, thanh toán ví, đếm hạn mức đồng thời, ClamAV, ShopClone7 thật hay browser-responsive E2E.

## Trước khi triển khai trên server

1. Sao lưu **mã nguồn, `.env`, MongoDB**; **không phát tán ZIP công khai** vì chứa `.env` production từ bản cũ.
2. Cài đầy đủ Node/npm phù hợp với Next 16, rồi chạy:

```bash
npm ci
npm run test:marketplace
npm run typecheck
npm run build
npm run db:preflight:marketplace
npx tsx scripts/marketplace-create-indexes.ts
npm start
```

3. Kiểm thử staging với replica set và số dư test: hai Buyer cùng mua suất Flash Sale cuối cùng, ngân sách chỉ đủ một đơn, mua lại idempotency key, hai Buyer cùng dùng combo cuối cùng, không cộng dồn khuyến mãi, giao hàng tức thì và thủ công, hủy/hoàn tiền, báo giá và voucher cũ, hai Admin thao tác cùng một yêu cầu quảng bá.
4. Đối soát giao dịch ngân hàng thật trước khi Admin bật quảng bá/Premium. Chưa có chứng từ tự động, hóa đơn, hoàn tiền dịch vụ quảng cáo hoặc thống kê click/view quảng cáo chuyên sâu.
5. Chỉ bật `sellerPromotions`, `flashSales` và `sellerBundles` trong `/adminPanel/marketplace/features` sau khi các bài test tiền, kho, hạn mức và chỉ mục database đạt.
6. Kiểm thử upload ảnh khi `clamd` hoạt động; video vẫn chỉ chia sẻ URL Drive. Kiểm tra phân quyền nhiều Admin/Seller và SEO, các menu dịch vụ VNHost trước khi thay website đang chạy.

## Phần chưa được nghiệm thu hoặc chưa làm

- Chưa xây API chuyển khoản ngân hàng tự động **theo đúng yêu cầu KHÔNG tự duyệt rút tiền của người dùng**, không xem đây là thiếu tính năng.
- Chưa có quảng cáo theo CPC/CPM, ngân sách click, báo cáo chuyển đổi nâng cao, hóa đơn điện tử tự động hoặc gia hạn Premium tự động. Hiện là **đăng ký quảng bá trả phí cố định theo ngày, Admin xác minh thủ công**.
- Chưa có hệ thống AI hoặc quy tắc tự động trừng phạt gian lận; hiện là **điểm ưu tiên kiểm tra và xét duyệt bởi Admin**.
- Chưa hoàn tất build/typecheck, thử giao dịch thật, E2E browser và kiểm định tải/concurrency. **Không coi bản này là đã sẵn sàng production.**

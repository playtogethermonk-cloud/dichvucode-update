# VNHost Marketplace — Ads / Premium / Analytics / Risk (Code-first)

Ngày cập nhật: 17/11/2026. Nguồn: `vnhost_marketplace_premium_ads_flash_bundle_risk_update.zip`.

## Phạm vi và nguyên tắc

Đợt này tập trung **Ưu tiên 2 (quảng cáo, Premium) + Ưu tiên 3 (Analytics, tín hiệu rủi ro)**. Không chạy `npm ci`, `npm run build`, typecheck, test:marketplace, test E2E, thử MongoDB/API hoặc test thanh toán. Người vận hành sẽ build trên server và cung cấp log lỗi để sửa trong đợt tiếp theo. **Chưa chứng minh các luồng mới chạy production.**

Giữ nguyên VNHost UI gốc, Admin có nhiều tài khoản, Seller không dùng API ShopClone7, rút tiền Seller **chỉ có Admin duyệt và chuyển thủ công**, chat chỉ upload ảnh, video qua link Google Drive, và cấu hình Marketplace/SEO gốc.

## 1. Quảng cáo theo ngày, CPC, CPM

- Admin cấu hình: giá theo ngày, giá mỗi click hợp lệ (CPC), giá mỗi 1.000 hiển thị hợp lệ (CPM) ở `/adminPanel/marketplace/promotions`.
- Seller đăng ký trên `/seller/promotions`, có lựa chọn gói, sản phẩm, số ngày (1–30), ngân sách trả trước và **giới hạn chi tiêu/ngày** (tùy chọn).
- Seller cung cấp mã ngân hàng; **chỉ Admin xác minh đã thực nhận tiền rồi mới kích hoạt**. Hệ thống không trừ ví tự động, không tự duyệt chuyển tiền.
- Chiến dịch CPC/CPM tính chi phí theo hành vi *của tài khoản đăng nhập*, không tính khách vãng lai. Mỗi Buyer tối đa 1 impression và 1 click hợp lệ trên mỗi chiến dịch/ngày. Không tính lượt Seller tự xem/click. Click đòi hỏi impression tương ứng.
- Impression chỉ ghi nhận khi ít nhất 50% card tài trợ xuất hiện trên màn hình (IntersectionObserver). Mọi card có nhãn **Được tài trợ**; không xếp chung với kết quả tự nhiên mà không có nhãn.
- Chi phí được tăng trong MongoDB transaction, tối đa ngân sách trả trước và ngân sách/ngày; hết ngân sách tổng, chiến dịch chuyển trạng thái EXHAUSTED.
- Dữ liệu `MarketplaceAdEvent` giữ tối đa 180 ngày để phục vụ điều tra, còn bộ đếm cộng dồn được lưu tại bản ghi chiến dịch. Vẫn cần chống bot/click farm nâng cao trước khi dùng làm số liệu tính tiền cuối cùng.
- Lượt chuyển đổi được gán theo click gần nhất của Buyer đối với chính sản phẩm đó trong 7 ngày, gắn với order ở transaction checkout. **Đây là số đơn đã tạo, không phải doanh thu đã quyết toán và không phải bằng chứng nhân quả.**

## 2. Premium, gia hạn, hoàn phí và chứng từ

- Seller tiếp tục yêu cầu gói Premium theo ngày và thanh toán chuyển khoản do Admin đối soát.
- Khi gia hạn Premium còn hiệu lực, Admin duyệt thanh toán mới; quyền lợi được nối đến cuối kỳ cũ + số ngày mới, vẫn chỉ có một bản ghi quyền lợi ACTIVE. Yêu cầu cũ chuyển RENEWED để giữ lịch sử.
- Worker `/api/internal/marketplace/process` xử lý kỳ hết hạn, thông báo một lần khi Premium còn dưới 72 giờ. **Không tự gia hạn hoặc thu tiền**.
- Seller có nút đề nghị hoàn phí kèm lý do. Admin quyết định từ chối hoặc xác nhận **đã hoàn chuyển khoản ngân hàng** thủ công, cần mã chuyển khoản thực và số tiền; quyền lợi sẽ ngừng khi xác nhận hoàn. Không tự cộng/trừ ví.
- Seller có phiếu đối soát tại `/seller/promotions/[id]/receipt` với mã yêu cầu, kỳ hạn, số tiền, mã ngân hàng và trạng thái; in/lưu PDF qua trình duyệt. **Không phải hóa đơn điện tử/VAT hợp pháp**.

## 3. Phễu Analytics Seller và toàn sàn

- Seller: `/seller/analytics`, chọn cửa sổ 7/30/90 ngày; lượt xem từ Buyer đăng nhập, thêm vào giỏ, bắt đầu checkout, đơn đã đặt, đơn hoàn tất, đơn hoàn tiền, số lượng và giá trị đơn. Nêu rõ tỷ lệ đặt/xem chỉ **mang tính tham khảo**, không phải cohort theo phiên.
- Admin: `/adminPanel/marketplace/analytics` với thống kê toàn sàn và theo gian hàng, doanh thu đơn đặt và hoàn tiền, click/hiển thị quảng cáo, giá trị đơn gán từ quảng cáo. Có **xuất CSV** với xử lý dữ liệu do Seller nhập để giảm rủi ro CSV formula injection.
- Các bộ đếm được lấy từ các model dữ liệu thực; không đưa sản phẩm, đánh giá, doanh thu demo.
- Client instrument sự kiện thêm giỏ và bắt đầu checkout. Mọi sự kiện theo người đăng nhập, chống đếm lặp theo sản phẩm/loại/ngày. Không tracking fingerprint/IP.

## 4. Cảnh báo rủi ro & Buyer

- Bổ sung tín hiệu bất thường để **Admin rà soát thủ công**: tài khoản tự giới thiệu, đặt nhiều đơn trong 24h, nhiều voucher khác nhau trong 30 ngày, tập trung click quảng cáo vào ít tài khoản. Điểm rủi ro có lý do, không tự trừ tiền, khóa shop, khóa User hay thu hồi doanh thu.
- Admin `/adminPanel/marketplace/risk` có bảng Buyer cần đối chiếu; Seller vẫn có quyền giải trình/kháng nghị từ các hồ sơ rủi ro cũ.
- Heuristic là cảnh báo vận hành, không phải bằng chứng gian lận; không dùng một mình để kết luận.

## 5. Model / code bổ sung

**File mới (5):**
- `src/features/marketplace/promotion-analytics-models.ts`
- `src/features/marketplace/ad-metering.ts`
- `src/features/marketplace/promotion-maintenance.ts`
- `src/app/adminPanel/marketplace/analytics/page.tsx`
- `src/app/seller/promotions/[id]/receipt/page.tsx`

**File thay đổi (16):**
- `src/features/marketplace/promotion-models.ts`
- `src/features/marketplace/cart.ts`
- `src/features/marketplace/risk-signal-policy.mjs`
- `src/trpc/routers/marketplace-promotions.router.ts`
- `src/trpc/routers/marketplace-analytics.router.ts`
- `src/trpc/routers/marketplace-risk.router.ts`
- `src/components/marketplace/sponsored-products.tsx`
- `src/components/admin/admin-menu-config.ts`
- `src/app/seller/promotions/page.tsx`
- `src/app/seller/analytics/page.tsx`
- `src/app/adminPanel/marketplace/promotions/page.tsx`
- `src/app/adminPanel/marketplace/risk/page.tsx`
- `src/app/marketplace/product/[slug]/page.tsx`
- `src/app/cart/page.tsx`
- `src/app/api/internal/marketplace/process/route.ts`
- `scripts/marketplace-create-indexes.ts`

## 6. Lưu ý khi tự build trên server

```bash
npm ci
npm run typecheck
npm run build
npx tsx scripts/marketplace-create-indexes.ts
npm start
```

Các công tắc quảng bá mới **vẫn chịu chi phối bởi `sellerPromotions`**, đang **tắt mặc định** tại `Admin > Marketplace > Tính năng mở rộng`. Khi test xong mới bật và dùng tài khoản Seller/Buyer thử với giao dịch kiểm soát. Cần MongoDB replica set do hệ thống giao dịch và đo ngân sách sử dụng transactions. Nếu index có dữ liệu trùng trước khi migrate, chạy migration/đối soát trước khi tạo index unique.

**Chú ý:** ZIP kế thừa `.env` có giá trị production từ bản nguồn. Giữ file riêng tư, không đẩy lên repo công khai.

## 7. Chưa hoàn tất trong đợt code-first

- Next.js build, TypeScript typecheck, thử GUI, test E2E và các transaction trên MongoDB thật **chưa được thực hiện theo yêu cầu của người dùng**.
- Chưa tích hợp đơn vị phát hành hóa đơn điện tử hợp pháp; phiếu hiện tại chỉ là phiếu nội bộ.
- Chưa có phân tích traffic khách vãng lai, chống bot/click farm chuyên nghiệp, tính phí quảng cáo độc lập đã được kiểm toán hoặc xác minh click là con người thật.
- Chưa tự động xử phạt Seller/Buyer; mọi quyết định tài chính và rút tiền giữ quy trình Admin thủ công.
- Chưa rà soát hiệu năng Analytics trên lượng dữ liệu hàng triệu đơn và hàng nghìn chiến dịch; cần phân trang/denormalization phù hợp khi mở rộng.

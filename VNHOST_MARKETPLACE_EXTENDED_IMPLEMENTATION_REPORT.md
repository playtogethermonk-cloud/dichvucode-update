# VNHost Marketplace — Báo cáo cập nhật tính năng mở rộng

**Đầu vào:** `vnhost_marketplace_native_ui_admin_toggles.zip` (không viết lại mã nguồn gốc).  
**Bản xuất:** `vnhost_marketplace_extended_native_ui.zip`.

## Phạm vi và những gì thực sự được thực hiện

Bản cập nhật giữ nguyên nền tảng Next.js/tRPC/Mongoose, UI gốc VNHost (`LandingPage`, `AppSidebar`, `DashboardHeader`, các component shadcn/UI và theme), hệ thống SEO Admin, menu dịch vụ cha-con gốc và ba menu MMO theo thứ tự **Mua tài nguyên → Khám phá gian hàng → Lịch sử mua**. Không đưa mục “Người bán” vào sidebar người mua. Seller chỉ có thể bán từ kho hoặc giao thủ công; ShopClone7 API tiếp tục nằm ở Admin.

### 1. Bảo hành và giao lại tài nguyên (mã nguồn mới)
- `MarketplaceWarranty`: người mua mở phiếu theo đơn đã giao, giới hạn thời gian bảo hành lấy từ đơn hàng (mặc định 48 giờ nếu chưa định nghĩa); một đơn một phiếu để tránh trùng.
- `MarketplaceDeliveryRevision`: các lần giao thay thế được lưu riêng, mã hóa, không ghi đè lần giao ban đầu. Chỉ Buyer của đơn đọc được nội dung bí mật thay thế; Seller/Admin thao tác qua quyền tương ứng.
- Seller có màn hình `/seller/warranty`, chỉ được thay hàng đủ số lượng của đơn (tối đa 50 dòng), dùng HMAC kho để chống trùng. Đối với đơn Official, Admin có thao tác thay hàng riêng; đơn API không được Seller giao lại.
- Người mua xem, chấp nhận hoặc chuyển phiếu bảo hành cho Admin tại `/customer/orders/[id]`. Admin có danh sách xử lý tại `/adminPanel/marketplace/features`.
- Bảo hành **không tự động hoàn tiền** hoặc âm thầm giải ngân. Tranh chấp tài chính cần qua luồng dispute/finance của hệ thống gốc.

### 2. Trao đổi Buyer–Seller theo đơn
- Bộ tin nhắn `MarketplaceOrderMessage`, giao diện `src/components/marketplace/order-chat.tsx` trong lịch sử mua và đơn hàng Seller.
- Người tham gia là Buyer, Seller sở hữu đơn, nhân viên quyền ORDERS/SUPPORT và Admin. Có giới hạn số lượng/nội dung, rate limit và thông báo qua VNHost.
- Giao diện không sử dụng server chat bên ngoài; làm mới lịch sử theo thao tác, chưa triển khai realtime/WebSocket hoặc tệp đính kèm.

### 3. Người mua: tiện ích khám phá
- Mua hàng: tìm kiếm, lọc danh mục, hình thức giao, khoảng giá và sắp xếp. So sánh tối đa 3 sản phẩm đang hiển thị theo dữ liệu thực.
- Yêu thích sản phẩm, theo dõi gian hàng, lưu tìm kiếm và xem danh sách tại `/customer/marketplace`.
- Đăng ký thông báo hàng có lại cho hàng Seller từ kho; khi Seller nhập hàng, người theo dõi nhận thông báo VNHost (xử lý tối đa 100 đăng ký đầu mỗi lần nhập — cần worker mở rộng cho tải rất lớn).
- Hỏi đáp công khai sản phẩm có kiểm soát, Seller được phép trả lời, Admin có thể ẩn nội dung.
- Trang chi tiết đơn bổ sung liên kết **Mua lại** (chỉ dẫn đến trang sản phẩm nếu kênh và shop đang hoạt động; không tự trừ tiền), mô tả và điều kiện sản phẩm đã chụp tại thời điểm mua.
- Không tạo sản phẩm, doanh thu, đánh giá hoặc gian hàng demo.

### 4. Seller Center: sản phẩm, kho, nhân sự, báo cáo
- Import tối đa 30 sản phẩm mỗi lần bằng **CSV/TSV**, parser hỗ trợ cột có dấu nháy, xem trước, kiểm tra đầu vào; import theo transaction. **Chưa hỗ trợ XLSX**.
- Sao chép sản phẩm (sản phẩm mới ban đầu ở trạng thái tạm ngừng); bật/tắt hàng loạt (tối đa 100 sản phẩm/lệnh).
- Nhóm biến thể thông qua `variationGroup`/`variationLabel`, mỗi biến thể vẫn là sản phẩm có giá, kho, checkout riêng.
- Lịch giảm giá (`salePrice`, `saleStartsAt`, `saleEndsAt`) có hiệu lực trong **checkout backend** chứ không chỉ trên card frontend; mẫu giá hiển thị ở các trang chính cũng cập nhật.
- Trang `/seller/tools`: chế độ tạm nghỉ (chặn đơn mới nhưng xử lý đơn cũ), sức khỏe gian hàng với số liệu thật (tổng đơn, hoàn tất, tranh chấp, quá hạn, đánh giá), phân quyền tối đa 10 nhân viên theo PRODUCTS/ORDERS/SUPPORT (không có FINANCE/API).
- Trong các router Seller, mọi product/stock/ship vẫn kiểm tra gian hàng và quyền; Seller không được tạo `SUPPLIER_API`.

### 5. Trung tâm yêu cầu mua / báo giá
- Buyer có thể đăng yêu cầu tài nguyên với ngân sách/danh mục; Seller gửi báo giá qua `/seller/requests`.
- Tính năng **mặc định tắt**, bật tại Admin Feature Settings. Báo giá **chỉ để trao đổi**, chưa có nút “chấp nhận báo giá” tạo đơn và chưa tự trừ ví; việc bán thực tế vẫn qua sản phẩm/check-out VNHost. Đây là bản nền tảng ban đầu, không phải dịch vụ Fiverr hoàn chỉnh.

### 6. Finance / Admin kiểm soát
- Bổ sung ngưỡng số tiền rút Seller cần **hai tài khoản Admin khác nhau** thao tác PROCESS và xác nhận PAID, mặc định 10.000.000đ (cấu hình tại `/adminPanel/marketplace/finance`). Lưu `processedBy`, `paidApprovedBy` và mã tham chiếu chuyển khoản.
- Không thay thế quy trình ngân hàng thủ công; không tự động chuyển khoản. Quyền tài chính không cấp cho nhân viên Seller.
- Trang `/adminPanel/marketplace/features` có 7 công tắc lưu trong MongoDB và lưu nhật ký người thay đổi, danh sách phiếu bảo hành chuyển cấp. Các công tắc nghiệp vụ cơ bản về tiền, bảo mật và phân quyền không thể tắt.

### 7. Cơ sở dữ liệu và tích hợp
- Thêm 13 model/collection: `MarketplaceWarranty`, `MarketplaceDeliveryRevision`, `MarketplaceOrderMessage`, `MarketplaceFavorite`, `MarketplaceFollow`, `MarketplaceSavedSearch`, `MarketplaceRestockWatch`, `MarketplaceProductQuestion`, `MarketplaceStaff`, `MarketplaceBuyerRequest`, `MarketplaceQuote`, `MarketplaceFeatureSettings`, `MarketplaceFeatureAudit`.
- Chỉnh model Product/Store/Order với thông tin bảo hành, biến thể, giảm giá, trạng thái nghỉ bán và snapshot điều kiện bán.
- Đăng ký router mới `marketplaceExtensions` và `adminMarketplaceExtensions` trong tRPC.
- `scripts/marketplace-create-indexes.ts` được cập nhật để tạo index cho các collection mới.
- Giữ `MARKETPLACE_ENABLE_LIVE_API_PURCHASES=true` và các cấu hình production trong `.env` theo bản ZIP đầu vào; **không thay thế key cũ, không bật quyền API cho Seller**.

## Kết quả kiểm tra có thể xác minh trong môi trường này

- `npm run test:marketplace`: **47/47 Node tests đạt** (bao gồm chính sách/CSV/bảo hành/giá bán/snapshot/cấu trúc và các hồi quy Marketplace trước đó).
- `scripts/marketplace-static-smoke.cjs`: **PASS**.
- `scripts/marketplace-parse-check.cjs`: **887 file TS/TSX, 0 lỗi cú pháp**.
- `npm run build`: **CHƯA ĐẠT** — lỗi `sh: next: not found`. Không cài được Next.js từ npm vì lỗi kết nối/DNS npm registry trong môi trường hiện tại.
- `npm run typecheck`: không thể xác minh đầy đủ khi thiếu dependencies.
- **Chưa** chạy trên MongoDB replica set, **chưa** test end-to-end trình duyệt, **chưa** giao dịch tiền thật hoặc ShopClone7 API thật. Không được hiểu “test offline PASS” là nghiệm thu production.

## Những tính năng trong đề xuất trước vẫn chưa hoàn thiện đầy đủ

- Chat realtime/WebSocket, đính kèm ảnh/video và bằng chứng giao qua tệp.
- Giao hàng **từng phần**, hoàn tiền **từng phần**, tự động đối soát ngân hàng và tự động chuyển khoản.
- Voucher theo ngân sách Seller/VNHost, Flash Sale toàn sàn, quảng cáo trả phí, gói Seller nâng cao, combo checkout, tích hợp Affiliate MMO chi trả tự động.
- Import XLSX thật, các mẫu thuộc tính chuyên sâu theo danh mục, phân tích chuyển đổi/lượt xem, lưu tìm kiếm **và tự báo khi có sản phẩm mới** (hiện chỉ lưu tìm kiếm).
- Chấp nhận báo giá để tự tạo đơn và giữ tiền.
- Hệ thống phát hiện gian lận/điểm tin cậy tự động đầy đủ (hiện có thống kê thực, kiểm soát quyền, giới hạn thao tác và các cảnh báo hiện hữu).

**Lý do chưa bật các nghiệp vụ tài chính mới:** chưa thể chạy build thực tế/kiểm thử MongoDB và giao dịch ngoài hệ thống. Bổ sung logic trừ tiền từng phần hoặc payout tự động chưa kiểm chứng sẽ có rủi ro gây mất tiền.

## Các bước triển khai trên môi trường staging của bạn

1. **Sao lưu** cơ sở dữ liệu MongoDB và mã nguồn đang chạy. Không giải nén đè lên production đang xử lý đơn.
2. Dùng Node.js đúng phiên bản theo `package.json`/README; tại thư mục mã nguồn chạy `npm ci` với internet.
3. Chạy `npm run test:marketplace`, `npm run typecheck`, `npm run build` và sửa mọi lỗi trước khi mở web.
4. Đảm bảo MongoDB là replica set có transactions. Chạy `npm run db:preflight:marketplace`, sau đó `npx tsx scripts/marketplace-create-indexes.ts` trên staging (kiểm tra trùng dữ liệu/index trước khi tạo).
5. Test: Admin duyệt Seller; Seller không được truy cập API; thêm sản phẩm/kho; Buyer mua từ kho và giao thủ công; chat; bảo hành/giao lại; Seller nghỉ bán; giảm giá checkout; rút tiền cần hai Admin; bật/tắt feature flags; ShopClone7 API bằng nguồn thử nghiệm; mọi dịch vụ VNHost cũ.
6. Kiểm tra 320/375/390/768/1024/1440/1920px và light/dark mode, kiểm tra SEO Admin và sidebar ba menu MMO.
7. **Chỉ** chuyển production sau khi build, migration/index, giao dịch thật giới hạn và đối soát đều đạt.

## Cảnh báo bảo mật

ZIP giữ lại `.env` production của đầu vào, có thể chứa JWT secret, key mã hóa, database URI và worker token. Đây là dữ liệu nhạy cảm; chỉ lưu trong nơi tin cậy. Việc đưa secrets vào source archive là để giữ đúng bản người dùng yêu cầu trước đó, không phải phương án phân phối chuẩn cho dự án công khai.

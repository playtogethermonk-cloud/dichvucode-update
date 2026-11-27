# VNHost Marketplace — Bản tiếp tục phát triển (2026-11-17)

**Mã nguồn đầu vào:** `vnhost_marketplace_extended_native_ui.zip`  
**Mã nguồn đầu ra:** `vnhost_marketplace_features_continued.zip`

## Trạng thái xác minh

- Đã **sửa mã nguồn trực tiếp**, bổ sung API, schema dữ liệu, trang frontend, worker và unit tests, trên bản ZIP đầu vào. Không chỉ lập kế hoạch.
- `npm run test:marketplace`: **60/60 bài kiểm thử Node offline đạt** (47 có sẵn + 13 bài mới); static-smoke PASS; phân tích cú pháp **896 file TS/TSX**, 0 lỗi cú pháp.
- **CHƯA có production build thành công.** `npm run build` báo `next: not found`. `npm ci` không cài được dependencies trong môi trường này (npm báo `Exit handler never called`, và môi trường trước đó gặp lỗi kết nối registry); `npm run typecheck` báo hàng loạt module thiếu (`mongoose`, `next`, `@types/node`...). Không nên coi đây là typecheck thành công.
- **CHƯA chạy được MongoDB replica set, thanh toán tiền thật, WebSocket qua trình duyệt, kiểm tra API ShopClone7 thật, kiểm tra giao diện nhiều thiết bị.** Mọi hạng mục tài chính mới cần kiểm tra cùng transactions thực tế.

## Các chức năng mới đã viết mã

### 1. Chat theo đơn nhận tin nhắn realtime
- `src/trpc/routers/marketplace-extensions.router.ts`: khi ghi tin nhắn thành công, phát event `market:order-message` thông qua `emitToUser` có sẵn của VNHost tới Buyer và chủ Seller, **không gửi nội dung bí mật trong event**.
- `src/components/marketplace/order-chat.tsx`: tự làm mới query khi nhận event Socket.IO; có polling dự phòng mỗi 15 giây nếu socket mất kết nối. Cơ chế phân quyền xem tin nhắn theo đơn từ phiên bản trước vẫn còn.
- **Chưa có** ảnh/video đính kèm hoặc lưu file chứng cứ: cần thiết kế upload riêng (chặn mã độc, kiểm soát quyền, giới hạn dung lượng).

### 2. Seller nhập sản phẩm Excel XLSX
- `src/lib/marketplace-xlsx.mjs`: parser XLSX theo chuẩn ZIP/OOXML cho worksheet đầu tiên, hỗ trợ inline/shared strings, tối đa **30 sản phẩm/lần**, giới hạn tệp **512 KB**, chặn file quá lớn, ZIP nguy hiểm và ô chứa công thức. Không thêm dependency npm.
- `marketplaceSellerProducts.previewExcel`: Seller/nhân viên có quyền PRODUCTS tải lên xem trước, server kiểm tra tệp và trả về dữ liệu đã chuẩn hóa; sau đó vẫn dùng `bulkCreate` hiện có để lưu sản phẩm.
- `src/components/marketplace/seller-bulk-tools.tsx`: chọn XLSX/CSV/TSV, xem trước hàng hóa thật trước khi đăng. Seller vẫn **không** được bán `SUPPLIER_API`.
- Giới hạn: chỉ hỗ trợ worksheet ở `xl/worksheets/sheet1.xml`, không xử lý formula/macros, ảnh, file XLS cũ hoặc Excel hàng nghìn dòng.

### 3. Voucher riêng cho từng gian hàng Seller
- `src/features/marketplace/voucher-models.ts` (voucher + lượt sử dụng có unique index theo Buyer); `voucher-policy.mjs` (chuẩn hóa mã, hiệu lực, giá trị tối thiểu, giới hạn giảm giá); router `marketplaceVouchers`.
- `src/app/seller/vouchers/page.tsx`: tạo, xem, bật/tắt voucher; phạm vi **một Seller**, mức giảm **1–80%**, có giới hạn lượt, thời hạn không quá 90 ngày, mỗi Buyer tối đa một lần cho một mã. Nhập mã tại `/cart`.
- `src/features/marketplace/cart.ts`: kiểm tra mã, đúng cửa hàng, thời hạn và số lượt; **tính giảm giá và ghi nhận redemption trong cùng MongoDB transaction với tạo đơn, ghi ví, giao kho**. Mã voucher được gắn vào fingerprint idempotency; không áp dụng cho hàng VNHost Official hoặc đơn mua qua báo giá.
- `sellerVouchers` thêm vào Admin `/adminPanel/marketplace/features`, **mặc định tắt** vì checkout/đối soát trên database thật chưa nghiệm thu. Admin bật sau khi hoàn tất QA.
- Voucher đã dùng không tự trả lại lượt khi đơn bị hủy/hoàn; cần chính sách và xử lý kế toán bổ sung nếu muốn tái cấp lượt.

### 4. Báo giá có thể chấp nhận và thanh toán thật trong hệ thống VNHost
- Seller tạo báo giá **gắn với một sản phẩm thật** (giao thủ công hoặc kho của chính shop). Giá không vượt ngân sách Buyer. Buyer có thể chấp nhận, chọn lại báo giá, sau đó thanh toán một sản phẩm theo giá báo.
- `marketplaceExtensions.acceptQuote` và `reopenBuyerRequest`: khóa trạng thái trong transaction, kiểm tra quyền Buyer, gian hàng và sản phẩm. `MarketQuote` được thêm `productId`, `status`, `cartGroupId`; `MarketBuyerRequest` có `ACCEPTED` và `acceptedQuoteId`.
- `marketplaceCart.checkout` hỗ trợ `quoteId`: kiểm tra Buyer sở hữu yêu cầu, quote đã chọn, giá do server lưu, chỉ **1 sản phẩm × 1 số lượng**; đánh dấu `PURCHASED` **trong cùng checkout transaction** và bảo vệ chống thanh toán quote hai lần. Không cộng dồn voucher.
- UI Buyer `/customer/marketplace` có Chấp nhận báo giá, Chọn lại, Thanh toán báo giá; UI Seller `/seller/requests` cho chọn sản phẩm đang bán.
- Đây là thay đổi có ảnh hưởng đến **tiền thật**; bắt buộc kiểm thử cạnh tranh và replica set trước khi mở rộng.

### 5. Thông báo sản phẩm mới khớp tìm kiếm đã lưu
- Worker `processMarketSearchAlerts` chạy trong `/api/internal/marketplace/process` đã được bảo vệ bằng worker token.
- Dùng cursor theo sản phẩm, phân trang các tìm kiếm đã lưu, match từ khóa/danh mục/nguồn Official/Seller, tạo bản ghi duy nhất `searchId + productId` chống gửi trùng, thông báo qua hệ thống VNHost. Không dùng dữ liệu demo.
- Lần chạy đầu **bắt đầu từ catalog hiện có**, không spam thông báo cho tất cả sản phẩm cũ. Mỗi lượt worker chỉ quét 1 sản phẩm và tối đa 100 saved searches, xử lý nhiều lượt nếu nhiều đăng ký.
- Gửi thông báo hiện là best-effort; triển khai outbox retry/phân tán để tăng độ tin cậy ở quy mô cực lớn.

### 6. Thống kê 30 ngày của Seller từ dữ liệu thật
- `MarketProductView` ghi tối đa 1 lượt/người đã đăng nhập/sản phẩm/ngày, không lưu IP hoặc dấu vân tay trình duyệt; dữ liệu view tự hết hạn sau 90 ngày (TTL index).
- Router `marketplaceAnalytics.recordProductView` và `sellerProductAnalytics`: đếm lượt xem từ tài khoản đăng nhập, đơn hoàn tất, số lượng đã bán, giá trị đơn.
- `/seller/analytics` dùng Card/Table và theme VNHost; **không tạo chỉ số ảo**. Lượt xem chỉ đại diện người dùng đăng nhập, chưa phải tổng traffic hay tỷ lệ chuyển đổi đầy đủ.

### 7. Admin giám sát rủi ro Seller, không tự phạt
- `/adminPanel/marketplace/risk` và `adminMarketplaceRisk.watchlist`: cảnh báo gian hàng có nhiều đơn quá hạn, tranh chấp/hoàn tiền cao hoặc nhiều báo cáo chưa xử lý. Dữ liệu 30 ngày và báo cáo OPEN lấy trực tiếp MongoDB.
- Không tự khóa shop, không tự trừ tiền, không tự kết luận vi phạm. Admin có đường dẫn đến danh sách đơn và báo cáo để kiểm tra.

### 8. Giữ UI / nghiệp vụ VNHost gốc
- Các màn hình mới dùng Card, Button, theme token và layout có sẵn, không thêm header/footer Marketplace riêng.
- Menu MMO vẫn **Mua tài nguyên → Khám phá gian hàng → Lịch sử mua**; không thêm menu Người bán vào sidebar người mua.
- Giữ nguyên cơ chế duyệt hồ sơ Seller, không duyệt từng sản phẩm, API ShopClone7 chỉ Admin, hệ thống SEO quản trị và menu cha–con dịch vụ Hosting/VPS/Proxy/Domain/Cronjob/Mã nguồn.

## Data migration / index cần tạo khi test staging

Mã nguồn có các model/index mới: `MarketplaceVoucher`, `MarketplaceVoucherRedemption`, `MarketplaceAlertCursor`, `MarketplaceAlertSent`, `MarketplaceProductView`, cùng trường `MarketplaceQuote.productId/status/cartGroupId`, `MarketplaceBuyerRequest.acceptedQuoteId/status`, `MarketplaceCartGroup.discountTotal/voucherCode`.

- Chạy **sao lưu MongoDB trước**, đảm bảo replica set có transaction.
- Sau khi `npm ci` và cấu hình môi trường staging: `npm run db:preflight:marketplace`.
- Sau đó chạy `npx tsx scripts/marketplace-create-indexes.ts` để tạo unique/index của các model mới.
- Báo giá **cũ** (nếu đã tồn tại trước bản cập nhật, chưa có `productId`) cần Seller cập nhật để chọn sản phẩm giao, rồi Buyer mới chấp nhận được.
- Không xóa/ghi đè dữ liệu người mua, đơn hoặc dịch vụ gốc.

## Các phần chưa thể coi là hoàn tất / chưa đưa vào production

- Hoàn tiền từng phần và giao từng phần liên kết với sổ cái; hệ thống tự động chuyển khoản ngân hàng và đối soát ngân hàng bên ngoài.
- Đính kèm file/ảnh/video trong chat, kiểm soát mã độc và chứng cứ tệp bảo mật; WebSocket đa node cần kiểm thử adapter Redis nếu dùng nhiều process.
- Flash Sale toàn sàn theo ngân sách, quảng cáo trả phí, combo sản phẩm với kho và quyết toán riêng, gói Seller subscription, Affiliate Marketplace chi trả tự động.
- Hệ thống chống gian lận tự động đủ kiểm chứng, điểm Seller trust/risk có cơ chế giải thích và kháng nghị; hiện mới có giám sát theo số liệu thực.
- Build, typecheck, kiểm thử trình duyệt mobile/tablet/desktop và giao dịch thật chưa đạt do thiếu dependencies/kết nối môi trường.

## Kịch bản test ưu tiên trên staging

1. `npm ci && npm run test:marketplace && npm run typecheck && npm run build`.
2. `npm run db:preflight:marketplace` + tạo indexes; xác minh unique indexes hoạt động trước voucher và báo giá.
3. Admin bật `sellerVouchers`, Seller tạo mã, Buyer mua cùng giỏ hàng nhiều shop: **chỉ shop sở hữu mã được giảm**; người dùng thứ hai/đặt trùng/idempotency vẫn xử lý đúng; hết lượt, hết hạn, hoàn tiền, rollback khi thiếu ví không tạo redemption giả.
4. Seller báo giá gắn với sản phẩm, Buyer chấp nhận/đổi báo giá/checkout; thử đồng thời 2 tab và mất mạng sau thanh toán; bảo đảm chỉ ghi **một** giao dịch và không mất tiền.
5. Seller import XLSX và CSV, kiểm tra file sai định dạng, hơn 30 sản phẩm, formula, dữ liệu không hợp lệ, Seller bị khóa, nhân viên không có quyền.
6. Chat: gửi/nhận realtime, mất socket vẫn tự cập nhật, chặn xem tin nhắn đơn khác.
7. Thông báo tìm kiếm: sản phẩm mới phù hợp/không phù hợp scope; worker chạy lặp không gửi trùng; Seller nghỉ bán/Marketplace tắt thì không gửi thông báo bán hàng mới.
8. Admin risk và Seller analytics với dữ liệu thực; thử các trường hợp không có dữ liệu.
9. Kiểm thử lại SEO Admin, menu dịch vụ cũ, API chỉ Admin, giao hàng tức thời/thủ công, quyết toán/rút tiền.

**Bảo mật:** ZIP kế thừa `.env` production từ bản đầu vào, có thể chứa dữ liệu bí mật. Không đưa ZIP lên kho công khai hoặc gửi người không có quyền. Nên tách secrets ra khỏi source archive sau khi cập nhật server.

# VNHost Marketplace 2.0 — Giai đoạn triển khai đầu tiên

Ngày cập nhật: 2026-11-17. Mã nguồn được phát triển dựa trên `vnhost.zip` gốc và tham khảo hợp đồng API ShopClone7 từ `shopclone7.zip`. **Không chép hoặc chạy PHP ShopClone7**; không tích hợp các đoạn kiểm tra license bên thứ ba.

## Đã có mã nguồn

- Trang chủ `/` thay landing cũ bằng sàn MMO; `/marketplace`, chi tiết `/marketplace/product/[slug]`, danh sách `/shops`, trang `/shop/[slug]`.
- Thiết kế lại `/dashboard` ưu tiên MMO: ví, đơn MMO, sản phẩm, lời mời mở shop. Giao diện responsive Tailwind từ điện thoại tới desktop.
- Sidebar đăng nhập thêm chợ MMO và Seller theo trạng thái; giữ **nguyên các menu cha/con và URL** của Mã Nguồn, Domain, Cronjob, Logo, Website, Hosting, VPS, Proxy trong bản gốc.
- Nộp hồ sơ Seller `/seller/register`, xem trạng thái `/seller/application`. Chỉ Admin duyệt tại `/adminPanel/marketplace/seller-applications`; Admin có thể phê duyệt, yêu cầu bổ sung, từ chối. Tạo shop sau khi phê duyệt. Một tài khoản / một shop.
- Sản phẩm Seller tự công khai, không có hàng chờ duyệt từng sản phẩm. Giới hạn nội dung cơ bản và ngăn Seller không được duyệt thao tác ghi dữ liệu. **Bộ lọc nội dung tự động hiện mới là bước kiểm tra cơ bản, KHÔNG phải hệ thống kiểm duyệt hoàn chỉnh.**
- Seller `/seller/dashboard`, `/seller/products`, `/seller/inventory`, `/seller/orders`: tạo sản phẩm giao ngay/giao thủ công, tạm ngừng, nhập kho dữ liệu được mã hóa AES-GCM, chống nhập trùng nội dung, giao đủ hàng thủ công. Seller không có endpoint và menu API.
- Buyer `/customer/orders`, `/customer/orders/[id]`: xem tình trạng đơn và nhận dữ liệu đã giao. Chủ đơn là người duy nhất được xem tài nguyên đã giải mã.
- Checkout bằng ví VNHost cho `INSTANT_STOCK` và `MANUAL`, giữ tiền bằng reservation ObjectId, claim kho nguyên tử, chống double-sale cùng một bản ghi, khóa đơn trùng bằng idempotency key. Khi API hoặc thanh toán không rõ kết quả thì vào `RECONCILING` và không hoàn/mua lại tự động.
- Đơn thủ công quá hạn có endpoint khách tự yêu cầu hủy **chỉ khi chưa giao**, trả lại tiền đang giữ. Khiếu nại trong vòng 48 giờ sau khi giao; chỉ ghi trạng thái và giữ tiền, cần quy trình giải quyết tiếp theo.
- Admin `/adminPanel/marketplace/orders` tra cứu đơn và các trường hợp đang đối soát/tranh chấp.
- Admin `/adminPanel/marketplace/suppliers`: thêm/tắt nguồn ShopClone7, lưu khóa mã hóa, **đọc thử số dư** `/api/profile.php` và **xem trước sản phẩm** `/api/products.php`. Chỉ sử dụng HTTPS host có tên trong `MARKETPLACE_API_ALLOWED_HOSTS` của máy chủ. Cấm redirect và có timeout.

## Chưa hoàn thành — tuyệt đối không bật giao dịch tiền thật đại trà

1. **Mua và giao tự động qua API** ShopClone7 (`POST /api/buy_product`), đồng bộ/import sản phẩm chính thức VNHost, đối soát lỗi timeout. Đã có màn hình đọc nguồn nhưng **chưa thực hiện lệnh mua**.
2. **Seller payout:** sổ cái kép, phân chia phí sàn 5%, chuyển doanh thu từ tạm giữ sang khả dụng, xét duyệt và thực hiện rút tiền. Hiện các đơn có `CHARGED` đã trừ ví người mua nhưng **chưa cộng số dư Seller**; không coi đó là doanh thu được rút.
3. **Quyết toán tranh chấp/hoàn tiền:** admin resolve, hoàn tiền từng phần, luồng bảo hành, xử lý hàng giao lỗi; cron tự động hủy quá hạn hoặc tự quyết toán sau 48h.
4. Giỏ hàng đa Seller, lịch sử thao tác chính sách/risk score, thông báo/email và Seller upload ảnh/file; xếp hạng/đánh giá gian hàng.
5. QA tích hợp MongoDB replica set, kiểm thử đồng thời, e2e responsive và load test; chưa chạy được `next build` trong môi trường tạo bản ZIP (thiếu `node_modules`).

## Cấu hình

Cần các biến `.env` gốc của VNHost: `MONGODB_URI`, `ENCRYPTION_KEY`, cấu hình xác thực, Redis, v.v. Bổ sung:

- `MARKETPLACE_STOCK_HASH_SECRET`: khóa bí mật HMAC để chống Seller nhập trùng tài nguyên. Nếu bỏ trống, dùng `ENCRYPTION_KEY` (không nên đổi khóa tùy tiện vì sẽ mất khả năng nhận diện bản trùng).
- `MARKETPLACE_API_ALLOWED_HOSTS`: danh sách **hostname chính xác** của các nguồn ShopClone7 tin cậy, cách nhau bởi dấu phẩy, ví dụ `supplier-a.example.com,supplier-b.example.com`. Bỏ trống để **tắt mọi kết nối nguồn ngoài**.

**Không đưa API Key và dữ liệu tài khoản thật vào repository hay nhật ký.** Với môi trường staging, dùng key, ví và sản phẩm thử nghiệm, không dùng nguồn mua hàng sản xuất.

## Triển khai

1. Sao lưu database và toàn bộ file VNHost gốc. Tạo nhánh riêng; không nâng đè production.
2. Giải nén mã nguồn, chạy `npm ci`, cấu hình `.env` tương thích (không chứa secrets trong ZIP).
3. Chạy `npm run typecheck`, `npm run lint`, `npm run build` trên môi trường có dependencies, sửa mọi lỗi trước khi chạy thử.
4. Kiểm tra Seller mới nộp hồ sơ, admin duyệt, Seller đăng sản phẩm, nhập hai bản stock, buyer mua 1 bản, giao tự động và xem tài nguyên; kiểm tra hai buyer mua cùng bản stock cuối.
5. Kiểm tra Seller thủ công giao đủ số lượng, buyer khiếu nại, buyer hủy quá hạn, thử Seller bị khóa, Seller không có quyền API (gửi request thẳng lên tRPC).
6. Kiểm tra tất cả menu cha/con và các route dịch vụ cũ. Kiểm thử mobile ở 320/375/390/768/1024/1440/1920px.
7. Chỉ mở thu tiền thật sau khi hoàn thiện **sổ cái quyết toán, rút tiền, xử lý tranh chấp và đối soát**.

## Lưu ý tính toàn vẹn giao dịch

Checkout và giao hàng hiện có bước xử lý bù khi thất bại, nhưng **chưa thể đảm bảo tính nguyên tử end-to-end** giữa User wallet, MarketOrder và MarketStock khi tiến trình server bị chết giữa các bước. Đơn `RECONCILING` là trạng thái cần con người/worker xử lý; chưa có worker tự động khôi phục. Cần bổ sung transaction/outbox/recovery worker trước production.

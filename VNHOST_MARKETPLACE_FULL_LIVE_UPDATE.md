# VNHost Marketplace — cập nhật đồng thời API URL, Multi-Admin và Production Live

## Đã sửa trong mã nguồn

1. **ShopClone7 API cấu hình bằng URL trong Admin** (`/adminPanel/marketplace/suppliers`):
   - Thêm URL gốc HTTPS, tên nguồn và API Key (khóa luôn mã hóa ở MongoDB).
   - Kiểm tra URL + API Key trước khi thêm, sửa URL/tên/khóa sau khi tạo, kiểm tra số dư và duyệt sản phẩm nguồn.
   - Đã loại bỏ `MARKETPLACE_API_ALLOWED_HOSTS` trong `.env` và trong backend.
   - Kết nối chỉ cho phép HTTPS/public DNS, cấm private/localhost/link-local/credentials, không theo redirect, giới hạn dữ liệu trả về; URL mục tiêu được phân giải và kiểm tra ở thời điểm tạo kết nối. Nên bổ sung outbound firewall trên server.

2. **Multi-Admin và VNHost Official thuộc hệ thống**:
   - Bỏ `MARKETPLACE_OFFICIAL_OWNER_ID` hoàn toàn.
   - `MarketplaceStore.ownerType = SYSTEM` và không sở hữu bởi Admin cá nhân; một gian hàng Official cho nhiều Admin có quyền.
   - Khi sử dụng Admin API/worker, dữ liệu gian hàng Official cũ có thể được chuyển sang sở hữu hệ thống nếu chủ cũ là Admin hoặc có sản phẩm nguồn API. Trường hợp xung đột cần xử lý dữ liệu thủ công.
   - Sản phẩm và đơn chính thức mới sử dụng ID của **gian hàng hệ thống** để hạch toán nội bộ; không phải ID của một tài khoản Admin.
   - Quyết toán gian hàng Official ghi vào `platform:revenue`, không tạo số dư rút tiền của Seller/Admin.
   - Seller không thể đăng sản phẩm `SUPPLIER_API` và không có quyền đối với router API.

3. **Production full bật trong `.env` đóng gói**:
   - `SERVICE_COMMERCE_ENABLED=true`, Hosting/VPS commerce=true,
   - `SERVICE_PROVISION_MODE=live`, `ALLOW_PRODUCTION_SERVICE_PROVISIONING=true`,
   - `HOSTING_PROVISION_WORKER=true`, `VPS_PROVISION_WORKER=true`, `SERVICE_LIFECYCLE_WORKER=true`,
   - `CRON_ENGINE=true`, `MARKETPLACE_ENABLE_LIVE_API_PURCHASES=true`,
   - `MARKETPLACE_WORKER_AUTO_START=true`.
   - Giữ tên miền, PORT, MongoDB, Redis, JWT và ENCRYPTION_KEY cũ, không tự đổi các khóa có dữ liệu đang mã hóa.
   - `npm start` chạy custom server, tự gọi `/api/internal/marketplace/process` bằng worker token đã có, mỗi 30 giây.
   - Đồng bộ định kỳ nhà cung cấp có mapping mỗi ~15 phút, có khóa chống nhiều worker cùng đồng bộ.

4. **Giao hàng API**: giữ dấu lần mua bền vững `PREPARED -> SENDING -> CONFIRMED`, không gửi lại khi kết quả chưa chắc chắn; job `SENDING` chết quá 2 phút tự sang đối soát `RECONCILING`, không tự trừ/hoàn tiền khi chưa xác nhận. Lỗi HTTP 5xx không được coi là xác nhận chưa mua. Seller chỉ giao từ kho hoặc thủ công.

5. **Bảo tồn** SEO Admin VNHost, menu cha–con các dịch vụ cũ, giao diện Buyer/Seller/Admin và các thay đổi từ các phase trước.

## Những gì đã kiểm tra trong môi trường hiện tại

- `npm run test:marketplace`: **24/24 bài test Node.js đạt**.
- `node scripts/marketplace-parse-check.cjs`: **873 file TS/TSX, không phát hiện lỗi cú pháp**.
- Kiểm thử mạng ở chế độ offline xác nhận chặn HTTP, localhost, IP nội bộ và metadata IP trong lớp mạng nhà cung cấp.
- Không có package-lock thay đổi. Dependencies Next.js chưa cài thành công do mạng npm không sẵn có, nên **chưa build Next.js thành công**.
- Chưa có MongoDB replica set, API nhà cung cấp thật hoặc cổng thanh toán thực trong môi trường này để nghiệm thu giao dịch thật.

## Chạy build trên máy/server của bạn

> **Sao lưu nguyên database và mã nguồn production trước khi nâng cấp.** ZIP có `.env` chứa khóa thật; tuyệt đối không đưa lên git công khai.

```bash
npm ci
npm run test:marketplace
npm run typecheck
npm run build
npm run db:preflight:marketplace
npm start
```

Các giao dịch Marketplace dùng MongoDB transaction — MongoDB phải chạy ở **replica set** (một node replica set cũng được). URI hiện được giữ nguyên từ production gốc; `MONGODB_URI` đơn thuần không bật replica set.

## Những bước bắt buộc phải test thật

1. Backup MongoDB, kiểm tra MongoDB replica set và `npm run db:preflight:marketplace` thành công.
2. Admin A thêm API bằng HTTPS URL + key; test số dư, danh mục, đồng bộ, nhập một sản phẩm và bấm bật bán. Admin B nhìn thấy và quản lý cùng nguồn/gian hàng Official; không yêu cầu Admin ID trong `.env`.
3. Dùng API nguồn test và lượng tiền tối thiểu: mua một tài nguyên, quan sát `PREPARED/SENDING/CONFIRMED/DELIVERED`, nội dung bàn giao và hạch toán vào doanh thu hệ thống.
4. Thử timeout/5xx và restart worker sau khi đặt mua, xác minh trạng thái đối soát và không mua lần hai.
5. Seller đăng ký cần Admin duyệt hồ sơ, Seller đăng sản phẩm hợp lệ không cần Admin duyệt từng món, Seller không gọi được router API trực tiếp.
6. Mua từ kho Seller đồng thời, giao thủ công, khiếu nại, hoàn tiền, quyết toán, rút tiền và phí nền tảng.
7. Kiểm tra Hosting, VPS, Proxy, Domain, Cronjob, Mã nguồn, SEO Admin và trang responsive ở điện thoại/tablet/desktop.
8. Kiểm tra khóa API được lưu mã hóa, URL supplier không có IP nội bộ, nhật ký không chứa API Key.
9. Worker Hosting/VPS/lifecycle production được **bật**: kiểm tra API provider và quy trình hết hạn để tránh cấp phát/gia hạn/xóa ngoài ý muốn.

Nếu `npm ci`, `typecheck`, `build`, MongoDB preflight hoặc API test lỗi, không thể kết luận production đã sẵn sàng chỉ vì cờ `.env` là `true`.

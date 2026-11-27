# VNHost Marketplace 2.0 — Hướng dẫn cấu hình .env production

Nguồn: giá trị `.env` **gốc** do chủ dự án gửi, trộn với các biến mới trong `.env.example` của mã nguồn Marketplace bản SEO Admin được giữ nguyên.

## Giữ nguyên từ hệ thống cũ

- `NODE_ENV=production`, `HOSTNAME=127.0.0.1`, `PORT=1212`.
- URL `https://vnhost.vn`, tên app `VANCHUNGDEV`.
- Chuỗi kết nối MongoDB, Redis, JWT hiện tại và thời hạn JWT.
- **Giữ nguyên** `ENCRYPTION_KEY`; không thay khóa mã hóa nếu chưa có kế hoạch chuyển đổi dữ liệu.
- Các cờ bán/cấp phát dịch vụ hiện tại (`SERVICE_COMMERCE_ENABLED`, `SERVICE_HOSTING_COMMERCE_ENABLED`, `SERVICE_VPS_COMMERCE_ENABLED`, `SERVICE_PROVISION_MODE=live`, `ALLOW_PRODUCTION_SERVICE_PROVISIONING`, workers hosting/VPS) giữ đúng giá trị cũ; không lấy mặc định `false` từ `.env.example` đè lên.

## 8 biến `.env` gốc thiếu so với `.env.example` mới

| Biến | Giá trị trong file mới | Lưu ý |
|---|---|---|
| `WHM_API_TIMEOUT_MS` | `90000` | Timeout WHM |
| `VPS_API_TIMEOUT_MS` | `90000` | Timeout nhà cung cấp VPS |
| `PROXY_API_TIMEOUT_MS` | `90000` | Timeout Proxy |
| `MARKETPLACE_STOCK_HASH_SECRET` | *(trống)* | Có fallback khóa mã hóa cũ. Đừng đổi khi đã có fingerprint kho hàng nếu chưa migration. |
| `MARKETPLACE_API_ALLOWED_HOSTS` | *(trống)* | **Cần nhập domain HTTPS đáng tin cậy** trước khi dùng ShopClone7 API; khi trống, kết nối bị chặn. |
| `MARKETPLACE_WORKER_TOKEN` | **Đã tạo ngẫu nhiên** | Bảo vệ endpoint worker nội bộ. Không chia sẻ công khai. |
| `MARKETPLACE_ENABLE_LIVE_API_PURCHASES` | `false` | Giữ an toàn, không mua bằng tiền thật khi chưa kiểm thử. |
| `MARKETPLACE_OFFICIAL_OWNER_ID` | *(trống)* | **Cần ObjectId thực** của tài khoản Admin vận hành shop chính thức, chưa thể tự đoán. |

Bổ sung `NEXT_PUBLIC_SITE_URL=https://vnhost.vn` vì trang cấu hình VPS Admin có dùng biến này; nếu thiếu, trang có thể fallback về một domain khác.

## Cần xử lý trước khi vận hành Marketplace

1. **MongoDB transactions:** `MONGODB_URI` giữ nguyên như yêu cầu, nhưng MongoDB standalone không hỗ trợ transaction nhiều document. Cần cấu hình replica set và kiểm tra driver kết nối thành công; tùy cấu hình MongoDB, URI có thể cần `replicaSet=...` sau khi đã thiết lập đúng replica set. Chưa thay đổi URI trong file vì không thể xác nhận tên replica set.
2. **Nhà cung cấp ShopClone7:** nhập `MARKETPLACE_API_ALLOWED_HOSTS` theo domain thật, sau khi kiểm tra độ tin cậy.
3. **Gian hàng chính thức:** nhập `MARKETPLACE_OFFICIAL_OWNER_ID` theo một tài khoản Admin riêng với ObjectId tồn tại trong database, không sở hữu gian hàng Seller.
4. **Worker:** cấu hình lịch POST `/api/internal/marketplace/process` với header `Authorization: Bearer <MARKETPLACE_WORKER_TOKEN>` từ một scheduler tin cậy.
5. **API mua thật:** chỉ bật `MARKETPLACE_ENABLE_LIVE_API_PURCHASES=true` sau khi đã test thanh toán, kho hàng, đối soát API và retry trên staging.
6. **Khóa bí mật:** JWT secret được giữ nguyên từ cấu hình cũ nhằm tránh làm người dùng bị đăng xuất đột ngột; vì đã chia sẻ trong chat nên nên **thay JWT_SECRET có kiểm soát** trước khi triển khai công khai. `ENCRYPTION_KEY` cũng đã xuất hiện trong chat, nhưng **không được đổi tùy tiện**: cần kế hoạch re-encrypt dữ liệu.
7. **An toàn khi chia sẻ:** ZIP này chứa `.env` có bí mật production. Không đăng ZIP lên repo công khai hoặc chuyển cho người không được phép. Tốt nhất giữ `.env` trên server, thêm `.env` vào `.gitignore`.

## Triển khai

- Giải nén ZIP và giữ `.env` tại thư mục gốc của project (cùng cấp `package.json`).
- Đảm bảo máy chạy Node/npm có thể cài đủ dependencies. `npm ci`, rồi `npm run build` hoặc script build đã có trong dự án.
- Test trên staging trước; ZIP này **chỉ cập nhật cấu hình**, không xác nhận build thành công hoặc tích hợp đã chạy thực tế.

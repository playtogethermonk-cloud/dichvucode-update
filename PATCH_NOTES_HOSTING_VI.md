# Ghi chú triển khai – Hosting resources, WHM provisioning và Mobile Liquid Glass

## Phạm vi đã cập nhật

### 1. Thống kê Disk / Bandwidth

- Thêm `src/lib/hosting-resource-stats.ts` để chuẩn hóa số liệu từ các dạng phản hồi cPanel UAPI, WHM `accountsummary` và `showbw`.
- Luồng `usageStats` lấy dữ liệu song song, ưu tiên quota UAPI và có fallback sang `accountsummary` khi cần.
- Phân biệt rõ giá trị 0 thực tế, giới hạn không giới hạn và trạng thái API không cung cấp dữ liệu.
- Nếu API không trả được usage/limit, giao diện hiển thị `Chưa có dữ liệu` / `Chưa xác định`, không giả định thành 0.
- Nút làm mới giữ lại số liệu hợp lệ cũ khi lần truy vấn mới không có dữ liệu, đồng thời báo trạng thái làm mới phù hợp.

File liên quan:
- `src/lib/hosting-resource-stats.ts` (mới)
- `src/services/customer-service-actions.service.ts`
- `src/app/customer/history/hosting/dashboard/[id]/HostingDetailClient.tsx`

### 2. Email WHM và username tự động

- Khi tạo đơn mới, email từ hồ sơ người dùng được xác thực và lưu vào đơn hàng; loại bỏ email placeholder `.invalid` / `.localhost`.
- Với đơn hàng cũ thiếu email hợp lệ, provisioning truy xuất email hiện tại từ hồ sơ người dùng trước khi gọi WHM. Nếu không có email hợp lệ thì dừng và ghi nhận lỗi, không gửi placeholder.
- WHM `createacct` nhận email qua tham số `contactemail`.
- Username tự động được sinh từ tên miền theo thứ tự `domain1`, `domain2`, ...; tên được chuẩn hóa, bắt đầu bằng chữ và giới hạn tối đa 16 ký tự.
- Bỏ hàm tạo username ngẫu nhiên theo tiền tố chung ở giao diện.
- Trước khi tạo tài khoản, kiểm tra domain trên database nội bộ và WHM đích; kiểm tra username trên database nội bộ và WHM đích.
- Domain đã tồn tại là lỗi dừng, không đổi username để thử lại. Nếu WHM báo username vừa bị chiếm trong lúc chạy, chỉ luồng username tự động mới được thử hậu tố tiếp theo.
- Thêm collection giữ chỗ username với unique index theo `(serverId, username)` và `orderId`, giúp tránh hai worker/đơn hàng giữ cùng username trên một WHM server.
- Có đối soát an toàn cho lần retry khi tài khoản đã được WHM tạo ở lần chạy trước: chỉ nhận tài khoản khi reservation của chính đơn hàng khớp server, domain và username.
- Không thực hiện thao tác xóa tài khoản WHM đang tồn tại trong luồng provisioning.

File liên quan:
- `src/lib/hosting-username.ts` (mới)
- `src/models/hosting-username-reservation.model.ts` (mới)
- `src/services/hosting-order.service.ts`
- `src/services/hosting-provision.service.ts`
- `src/services/providers/whm.client.ts`
- `src/models/service-order.model.ts`
- `src/app/hosting/[id]/HostingPackageClient.tsx`

**Lưu ý vận hành:** unique index của collection `hosting_username_reservations` được tạo tự động khi luồng provisioning lần đầu sử dụng collection. Tài khoản MongoDB của ứng dụng cần có quyền tạo index. Cần xác minh quyền và phản hồi thực tế của WHM trên môi trường staging trước khi bật provisioning production.

### 3. Header Liquid Glass trên mobile

- Landing Page (`/`): giữ hiệu ứng Liquid Glass đã được áp dụng trước đó.
- Customer Dashboard (`/dashboard`) và các trang khách hàng dùng chung `DashboardHeader`: bổ sung kính mờ, blur/saturation, gradient khúc xạ, vùng sáng phản chiếu hai bên, highlight cạnh trên/dưới và bóng đổ có chiều sâu.
- Có biến thể Light Mode và Dark Mode; nền bán trong suốt vẫn giữ độ dễ đọc khi trình duyệt không hỗ trợ `backdrop-filter`.
- Phạm vi hiệu ứng giới hạn ở mobile/tablet (`max-lg`). Desktop giữ nguyên kiểu header cũ.
- Admin không bị ảnh hưởng vì sử dụng `AdminHeader` riêng và không dùng `DashboardHeader`.

File liên quan:
- `src/components/landing/LandingPage.tsx`
- `src/components/dashboard/dashboard-header.tsx`

## Kiểm tra đã thực hiện

- TypeScript transpile syntax check: **11/11 file TS/TSX đã sửa qua kiểm tra cú pháp**.
- Strict TypeScript check cho hai helper độc lập: **đạt**.
- Bộ kiểm thử helper/parser: **14/14 ca đạt**, bao gồm UAPI quota, WHM accountsummary, showbw, trạng thái unlimited/unknown, hậu tố username, giới hạn 16 ký tự và ký tự đầu là chữ.

## Kiểm tra chưa thực hiện được

- Chưa xác nhận `npm run typecheck`, `npm run lint` và `npm run build` toàn dự án: môi trường làm việc không có `node_modules`; lần cài dependencies bằng `npm ci` không hoàn tất trong giới hạn thời gian của phiên.
- Chưa gọi WHM/cPanel thực tế và chưa kiểm tra dữ liệu MongoDB production. Các ca parser dùng dữ liệu phản hồi mẫu; không phải kết quả lấy từ hosting live.
- Chưa triển khai lên website production.

Trước khi phát hành, cần cài dependencies và chạy lại `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`; sau đó kiểm thử một đơn hosting trên staging gắn với WHM test để xác nhận đúng định dạng phản hồi/domain lookup và quyền tạo index.

## Bảo mật gói bàn giao

- File `.env` chứa thông tin cấu hình/secret đã được loại khỏi ZIP bàn giao.
- `.env.example` được giữ lại. Khi triển khai, giữ file `.env` hiện tại của máy chủ và không thay bằng `.env.example`.

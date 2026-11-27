# Patch Notes — Telegram VPS API Alerts & Anti-Spam

## Vấn đề được xử lý

Template `admin_vps_provider_error` đã có trong trang Admin Extensions nhưng trước đây chỉ được gọi khi nhà cung cấp trả lỗi thiếu số dư đại lý. Các lỗi API khác (từ chối sản phẩm/chu kỳ, lỗi xác thực, lỗi HTTP, timeout) không gửi cảnh báo. Khi đạt ngưỡng khóa, nhánh cũ còn bỏ qua thông báo lỗi và các request bị chặn tiếp theo thoát trước khi vào nhánh gửi Telegram.

## Thay đổi

1. **Thông báo phản hồi API VPS**
   - Gửi `admin_vps_provider_error` cho mọi lỗi gọi API tạo VPS, không chỉ lỗi thiếu số dư.
   - Bao gồm cả luồng tạo trực tiếp trong `vps-order.service.ts` và luồng provisioning worker trong `vps-provision.service.ts`.
   - Bổ sung thông báo tương ứng cho gia hạn và nâng cấp VPS trong `customer-service-actions.service.ts`.
   - Lỗi cùng provider + message được throttle 60 giây/user; lỗi mới khác fingerprint vẫn được báo ngay.
   - Request/response JSON được giới hạn độ dài, redaction các khóa có tên chứa secret/token/password/authorization/api-key/credential, và HTML-escape trước khi chèn vào Telegram template.

2. **Cảnh báo khi anti-spam khóa VPS**
   - Bổ sung template `admin_vps_spam_blocked` và hiển thị trong `/adminPanel/extensions` để admin tùy chỉnh.
   - Khi số lần lỗi thiếu số dư liên tiếp đạt `vps_api_error_max_attempts` trong cửa sổ cấu hình, hệ thống khóa thao tác và gửi đúng một Telegram alert cho lần chuyển trạng thái sang blocked.
   - Alert bao gồm user, nhà cung cấp, số lần lỗi/ngưỡng, thời gian khóa, thời điểm hết khóa và lỗi gần nhất.
   - Những request lặp lại trong lúc đang khóa trả `429 TOO_MANY_REQUESTS`; không gửi thêm từng Telegram message để tránh alert spam.
   - Áp dụng guard cho mua VPS, gia hạn và nâng cấp VPS. Retry tự động của provisioning worker không được tính là thao tác spam từ người dùng.

3. **Đồng bộ giao diện cấu hình**
   - Cập nhật mô tả khu vực `Bảo vệ chống spam API VPS` trong Admin VPS Config cho đúng phạm vi mua/gia hạn/nâng cấp và hành vi Telegram.

## File thay đổi

- `src/lib/telegram-template.ts`
- `src/app/adminPanel/extensions/_tabs/TelegramTemplateTab.tsx`
- `src/lib/vps-insufficient-balance.ts`
- `src/models/vps-provider-rate-limit.model.ts`
- `src/services/vps-order.service.ts`
- `src/services/vps-provision.service.ts`
- `src/services/customer-service-actions.service.ts`
- `src/app/adminPanel/vps/config/AdminVpsConfigForm.tsx`

## Kiểm tra

- Đã chạy TypeScript `transpileModule` trên 8 file thay đổi: tất cả pass kiểm tra cú pháp TS/TSX.
- Đã thử `tsc --noEmit`; không thể hoàn tất typecheck toàn dự án vì bản source không có `node_modules` (có hàng loạt lỗi thiếu `react`, `mongoose`, `@trpc/server`, v.v.). Không ghi nhận diagnostic bổ sung ngoài nhóm lỗi phụ thuộc/thư viện bị thiếu ở các file service đã sửa.
- Chưa thể gửi Telegram live hoặc kiểm tra provider/DB thực tế trong môi trường đóng gói. Cần chạy staging sau khi deploy và bật cấu hình Telegram admin.

## Cấu hình cần có

Trong Admin Extensions, bật Telegram admin và cấu hình đúng Bot Token + Chat ID. Template `Phản hồi API VPS` và `Chặn spam mua VPS` sẽ được hệ thống tự gọi; không có công tắc bật riêng cho từng template. Ngưỡng anti-spam tiếp tục lấy từ Admin VPS Config (`vps_api_error_max_attempts`, `vps_api_error_block_seconds`).

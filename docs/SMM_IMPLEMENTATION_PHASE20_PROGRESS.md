# VNHOST V4.5.4 + SMMPANEL2 — P20 (đợt 3/4)

**Ngày**: 2026-11-22. Nền: ZIP P19, thư mục `worktree`; giữ nguyên hai ZIP gốc.

## Hạng mục bổ sung

### X05 — Sổ phiên trình duyệt, thu hồi thiết bị

- Model `auth_browser_sessions`, lưu **SHA-256 của JWT** (không lưu token), nhãn thiết bị đã chuẩn hóa, thời điểm phát hành, hết hạn, thu hồi. Index tokenDigest unique và TTL.
- `SMM_SESSION_CONTROL_ENABLED=false` mặc định. Khi bật, các lần đăng nhập mới qua password/2FA/Passkey/OAuth đăng ký phiên; đăng ký DB lỗi sẽ không phát cookie mới. `getSession`, tRPC context và các HTTP API trình duyệt đọc JWT trực tiếp đã được rà dùng `verifyBrowserToken` để từ chối phiên thu hồi; Socket.IO kiểm tra lúc handshake.
- `/smm/sessions` hiển thị tối đa 30 phiên và thu hồi phiên **khác** của chủ tài khoản. Phiên hiện tại thoát bằng logout, không đẩy khóa qua client.
- **Chưa hoàn thành**: rollout/cutover JWT cũ, chuyển tiếp thông báo ngắt Socket.IO đang kết nối, step-up xác thực nhạy cảm, nghiệm thu DB và phiên thật. Khi kích hoạt flag, các phiên có từ trước nhưng chưa đăng ký cần đăng nhập lại. Không bật trên production trước khi thử đủ luồng.

### X06 — Menu và màu nhấn SMM

- Allowlist cố định 7 đường dẫn SMM; admin chỉ thay thứ tự, hiện/ẩn, accent `neutral/indigo/teal`; catalog luôn bắt buộc hiện. Không hỗ trợ URL tùy ý/HTML/JS.
- Mô hình `smm_menu_config` unique configKey, trang `/adminPanel/smm/menu`; ghi cấu hình yêu cầu quyền SMM `access.manage` ở server.
- `SmmNavigation` chỉ thay menu chính của khu vực `/smm`; không can thiệp sidebar và theme của các ngành hàng khác. `SMM_MENU_CONFIG_ENABLED=false` mặc định.
- **Chưa hoàn thành**: cấu hình menu/theme toàn VNHOST, chưa thử DB.

### X07 — Thống kê UTM có sự đồng ý và tự xóa dữ liệu marketing

- Nút đồng ý ghi thống kê nguồn truy cập chỉ xuất hiện khi URL `/smm` có `utm_source` và người dùng chủ động chọn. Không gửi khi người dùng từ chối; chỉ cho slug giới hạn 60 ký tự.
- Model `smm_utm_daily` lưu số lượt tổng hợp theo UTC/source/medium/campaign, không lưu IP/userId/cookie/đơn/tiền; unique index bảo vệ upsert, TTL `expiresAt` 90 ngày tự xóa. Trang `/adminPanel/smm/attribution` chỉ có quyền `reports.read` được xem.
- `SMM_UTM_ENABLED=false` mặc định. Không đụng collection ví, ledger, đơn hay provider observations.
- **Chưa hoàn thành**: quy trình dọn log hệ thống tổng quát ngoài dữ liệu UTM; chưa thử TTL tự xóa trên staging. UTM do bên ngoài đặt có thể chứa định danh trong nhãn — cần chính sách không dùng mã UTM cá nhân hóa. Thống kê chỉ mang tính tham khảo, không đo mọi lượt truy cập.

## Kiểm thử và giới hạn

- Node test `node --experimental-strip-types --import ./scripts/smm-native-ts-loader.mjs --test tests/smm-*.test.mjs`: **123/123 đạt** (9 ca mới).
- Marketplace: **175/175 đạt**; static smoke đạt; TypeScript parse scan **1.098 file, 0 lỗi parse**.
- Bộ lõi `menu.ts` + `utm.ts`: `tsc --noEmit --strict` đạt.
- `npm run typecheck` toàn dự án: **không đạt trong môi trường này do thiếu node_modules** (Next, Mongoose, React, @types/node); chưa xác nhận `next build` hoặc MongoDB staging thật.
- Script `scripts/smm-p20-security-analytics-preflight.ts` **chỉ đọc** indexes staging và yêu cầu biến môi trường xác nhận. Chưa chạy do không có DB staging.

## Kết quả thống kê 29 chức năng

- **27/29**: có mã một phần, cần nghiệm thu.
- **2/29**: chưa có mã tương ứng (A11, X08).
- **0/29**: hoàn thành và nghiệm thu đầy đủ.
- Đợt 4/4 tiếp theo: A11 Child Panel và X08 Admin hỗ trợ phiên khách. Ngay cả sau đợt 4, 29 mục vẫn còn cần tích hợp thực và nghiệm thu trên staging/production.

## An toàn và bàn giao

- 3 flag P20 **đều tắt**. Giao dịch mua NCC thật vẫn khóa, không nạp dữ liệu tài khoản/ví SMMPANEL2.
- ZIP bỏ `.env`, các khóa riêng, dữ liệu SQL đã trích xuất, cache và node_modules.
- Không triển khai production. Bản này là source đang phát triển, không phải release đã nghiệm thu.

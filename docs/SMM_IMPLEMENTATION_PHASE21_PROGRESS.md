# Báo cáo P21 – Đợt cuối 4/4 (VNHOST V4.5.4 + SMMPANEL2)

Ngày: 2026-11-22. **Nền xác minh:** ZIP P20 trong cuộc trò chuyện, sửa trực tiếp `worktree`; giữ nguyên nguồn gốc và tắt toàn bộ giao dịch SMM thật.

## Mã vừa bổ sung

### A11 – Child Panel (chỉ đăng ký và xác minh domain)

- Model `smm_tenants`: chủ sở hữu duy nhất, slug duy nhất và domain duy nhất; tên thương hiệu và accent thuộc danh sách cố định.
- `src/services/smm/child-panel.service.ts`: chủ tài khoản tạo/cập nhật panel, domain thay đổi sẽ hủy xác minh trước, mã ngẫu nhiên 192-bit để xác minh TXT tại `_vnhost-smm.<domain>`; admin có quyền `tenant.review` xem danh sách và tạm dừng.
- Giao diện `/smm/child` và `/adminPanel/smm/child` chỉ quản lý và xác minh, chưa cung cấp trang giao dịch/white-label thực tế.
- Chặn host local, localhost, địa chỉ IP, chuỗi URL, `user@host`, dấu `/`, và subdomain không hợp lệ; không gửi HTTP tới URL người dùng cung cấp.
- `SMM_CHILD_PANEL_ENABLED=false` mặc định, hai nav item mới mặc định ẩn.

### X08 – Hỗ trợ phiên khách dạng chỉ xem, có consent

- Yêu cầu hỗ trợ 24 giờ có lý do, quản trị viên SMM phải có quyền `support.view` và VNHOST `admin=1`.
- Chỉ chủ tài khoản được duyệt/từ chối/thu hồi; phê duyệt có TTL 15 phút; xác thực ở server trên mọi lần xem.
- Chỉ trả tóm tắt SMM không nhạy cảm: username, số đơn, 5 ID/trạng thái/thời gian đơn gần nhất. Không trả token, cookie, mật khẩu, email, số dư, link đích, thao tác thay đổi tài khoản hoặc thanh toán.
- Audit sự kiện được ghi nguyên tử cùng trạng thái grant, các lượt xem ghi log riêng **trước** khi đọc dữ liệu; người dùng xem lại 30 lượt gần nhất.
- `smm_support_grants`: unique pending theo cặp admin/khách, TTL lịch sử 90 ngày. `smm_support_view_audit`: lịch sử xem và TTL 90 ngày.
- `SMM_SUPPORT_ACCESS_ENABLED=false` mặc định. Không thực hiện impersonation hoặc đăng nhập hộ.

## Kiểm thử

- SMM `node --experimental-strip-types --import ./scripts/smm-native-ts-loader.mjs --test tests/smm-*.test.mjs`: **138/138 đạt**.
- Marketplace `node --test tests/marketplace-*.test.mjs`: **175/175 đạt**; static smoke đạt; quét cú pháp **1.110 file TS/TSX, 0 lỗi parse**.
- `tsc` riêng các helper thuần `child-panel.ts`, `support-access.ts` và `menu.ts`: đạt.
- `npm run typecheck`: **không đạt vì thiếu node_modules** (React, Next.js, Mongoose, @types/node); **không được coi là kiểm thử build**.
- Chưa có MongoDB staging và DNS tùy biến kết nối thật để nghiệm thu end-to-end.
- P21 preflight index **chỉ đọc** tại `scripts/smm-p21-tenant-support-preflight.ts`, bắt buộc STAGING_READ_ONLY, SMM_MODE=mock, checkout=false và tên DB staging; chưa thực thi trên DB.

## Bảo mật và giới hạn trước khi production

1. A11 chưa triển khai provisioning DNS/SSL hoặc child panel thương mại. Để sản phẩm chạy trên domain riêng cần xác minh sở hữu, cấp SSL hợp lệ, định tuyến host, xác thực tenant ở **mọi** API/collection, quyền riêng tenant và thanh toán/đối soát độc lập.
2. X08 là phiên **xem thông tin SMM** có đồng ý chứ **không phải đăng nhập vào tài khoản khách**. Chưa test được cuộc đua quyền xem và thu hồi trên replica set thật, cũng chưa có step-up MFA ở hành động admin.
3. RBAC ở SMM chưa thay đổi quyền admin VNHOST ngoài phạm vi SMM. Không sửa `src/services/balance.service.ts`, JWT auth core, routes Marketplace hoặc Hosting/VPS.
4. Không bật flag P21 trên production cho đến khi chạy đủ typecheck/build, index/staging test, security review và quy trình vận hành.

## Tiến độ đúng thực tế

- **29/29 có mã ít nhất một phần** (P21 thêm A11/X08).
- **0/29 chưa bắt đầu**.
- **0/29 đã hoàn thành và nghiệm thu đầy đủ**.
- **29/29 vẫn cần hoàn thiện/kiểm thử nghiệm thu**.

Bảng đầy đủ: `docs/SMM_P21_STATUS_29.md`.

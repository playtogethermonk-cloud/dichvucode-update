# VNHOST V4.5.4 + SMMPANEL2 — Báo cáo triển khai P16 (2026-11-22)

## Mốc nguồn và phạm vi

- **Nguồn gốc**: `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip` (1.851 file), áp dụng bản vá tích lũy P15 `docs/SMM_PHASE15_CUMULATIVE_SOURCE_CHANGES.patch`, sau đó sửa trực tiếp mã nguồn P16.
- **Phạm vi đã chốt**: C01–C10, A01–A12, X02–X08 (29 mục); X01 không chọn.
- **Quyết định ZIP**: theo yêu cầu mới nhất của người dùng, đóng gói bản nguồn cập nhật sau mốc P16, **không đợi 29/29**; ZIP không phải bản production.
- **Cảnh báo**: vẫn còn nhiều mục thiếu. Không đánh dấu hoàn thành 29/29. Không triển khai production, không sửa hai ZIP gốc, không có giao dịch hay gửi thông báo thật.

## Mã bổ sung trong P16 — A07 (Email/Telegram)

1. `src/lib/smm/notifications.ts`: danh sách trạng thái được phép thông báo; quy tắc **ba khóa** `SMM_MODE=live`, `SMM_CHECKOUT_ENABLED=true`, `SMM_NOTIFICATION_DELIVERY_ENABLED=true`; lọc đơn QA, lệnh giao dịch không rõ, tình trạng tài khoản, opt-in và trạng thái đơn thay đổi; mẫu nội dung không chứa link mục tiêu hoặc dữ liệu ví.
2. `src/models/smm-notification-preference.model.ts`: sở thích nhận Email/Telegram theo user, **mặc định tắt**, unique `userId`.
3. `src/models/smm-notification-outbox.model.ts`: outbox có unique `(orderId,eventId,channel)` và trạng thái `PENDING/SENDING/SENT/NEEDS_REVIEW/SUPPRESSED`; email và Telegram là hai bản ghi riêng.
4. `src/services/smm/notification.service.ts`: đọc/cập nhật preferences, enqueue idempotent **bắt buộc gọi trong cùng MongoDB transaction với việc đổi trạng thái đơn**, worker nội bộ có giới hạn 1–10 sự kiện mỗi lượt, khóa atomic claim; nếu mất kết nối sau khi gửi, **không tự gửi lại** để tránh email/Telegram trùng. Chỉ dùng hàm gửi SMTP/Telegram và hệ thống user sẵn có của VNHOST.
5. `src/trpc/routers/smm.router.ts`: người dùng đã đăng nhập chỉ được đọc/sửa tùy chọn nhận thông báo của chính mình, có rate limit và log thay đổi.
6. `src/trpc/routers/admin-smm.router.ts`: admin chỉ có quyền xem thống kê outbox, **không có nút gửi lại**.
7. `src/app/smm/notifications/page.tsx` và `src/app/adminPanel/smm/notifications/page.tsx`: trang preferences cho khách, trang thống kê chỉ đọc cho admin. Đã thêm liên kết từ danh mục khách và trang admin SMM.
8. `scripts/smm-notification-preflight.ts`: kiểm tra MongoDB replica set và unique index ở **staging chỉ đọc**; từ chối production và môi trường cho phép gửi thật.
9. `.env.example`: thêm `SMM_NOTIFICATION_DELIVERY_ENABLED=false`, không chứa secret.
10. `tests/smm-notification-outbox.test.mjs`: 9 kiểm thử pure/static mới về cờ, opt-in, chống trùng, không gửi từ QA, HTML escape, index và ranh giới API.

## Quan trọng: ranh giới hoàn thành

- **Đã có mã:** UI opt-in, schema, chính sách template, outbox, worker chưa có HTTP/cron, thống kê admin, preflight chỉ đọc.
- **Chưa có:** kết nối sự kiện chuyển trạng thái **production** vào `enqueueSmmStatusEvent()` vì workflow mua/settlement thật chưa hoàn thành; chưa kích hoạt runner gửi; chưa test SMTP/Telegram staging, chưa tạo index trên DB staging, chưa test gửi đúng một lần trong tình huống lỗi mạng.
- Trên phiên bản hiện tại, worker **không được đăng ký vào API route, cron hay tRPC** và cả ba cờ bật gửi không đồng thời được bật mặc định. Không có thông báo thật được phát ra.
- **Không tự tạo thông báo từ giao dịch QA** (tránh gửi tới người dùng thật). `SmmNotificationOutbox` chỉ được enqueue bởi một transaction đổi trạng thái đơn thật trong tương lai.
- Quy tắc tránh gửi trùng: sau khi claim PENDING, trạng thái trở thành SENDING; nếu worker chết trước khi ghi SENT, hàng sẽ nằm ở SENDING chờ điều tra, **không tái phát tự động**. Mô hình này ưu tiên tránh gửi hai lần, có thể cần thao tác xử lý thủ công nếu không rõ kết quả.

## Kết quả kiểm tra P16

- `node --experimental-strip-types --test tests/smm-*.test.mjs`: **84/84 đạt** (logic / cấu trúc; không phải integration test MongoDB).
- `node --test tests/marketplace-*.test.mjs`: **175/175 đạt**.
- `node scripts/marketplace-static-smoke.cjs`: **PASS**.
- `node scripts/marketplace-parse-check.cjs`: **1.059 file TS/TSX, 0 lỗi cú pháp parse**.
- `tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck src/lib/smm/notifications.ts`: **PASS** (module thuần).
- `npm run typecheck` toàn dự án: **CHƯA ĐẠT** do bộ source không kèm node_modules; thiếu Next.js, mongoose, @types/node và các dependency. Không khẳng định build/production tương thích.
- **Chưa thử:** MongoDB replica set, idempotency qua DB thực tế, SMTP/Telegram, chức năng gửi đơn NCC, Next.js production build, quyền truy cập UI thực tế.

## Cần làm tiếp theo

1. Cài dependencies từ lockfile ở môi trường có npm registry và chạy `npm ci`, `npm run typecheck`, `npm run build`, bộ test đầy đủ.
2. Chuẩn bị MongoDB staging replica set tách biệt, tạo/kiểm tra index, test đồng thời và rollback cho C05/C06/P15 + outbox P16.
3. Hoàn thiện worker dispatch NCC có xác minh idempotency và bằng chứng `UNKNOWN_UPSTREAM`; tiếp tục hủy/refill thật. Không bật live trước khi test.
4. Sau khi có sự kiện canonical status trên đơn production, ghi outbox trong cùng transaction rồi test email/Telegram với tài khoản thử; giữ delivery flag tắt mặc định.
5. Tiếp tục A04/A06/A08/A09/A10/A11/A12, X03–X08 và các mục còn thiếu trong 29 chức năng.

## Khôi phục an toàn

Giải nén ZIP P16 vào môi trường **thử nghiệm**; tạo `.env` mới từ `.env.example` bằng giá trị của người vận hành (không lấy `.env` từ ZIP cũ). Tuyệt đối không kích hoạt cờ live/QA trước khi chuẩn bị MongoDB replica set và kiểm thử quyền.

# VNHOST V4.5.4 + SMMPANEL2 — P45 bước 6: API SMMv2 đặt đơn có scope

Đây là bản **source triển khai, chưa production sign-off**. Kế thừa P44 và các bước P45.1–P45.5.

## Mã mới

- `src/lib/smm/api-v2-live.ts`: request parser thuần cho `quote` và `add`, validate chính xác tham số form, `request_id`, giá VND, URL HTTPS, switch API write riêng, scope `orders.write`, hạn mức đơn.
- `src/app/api/v2/route.ts`: action đọc P42 được giữ nguyên; `quote` trả giá chưa chốt, `add` dùng **chính service transaction** `reserveLiveSmmOrder` có chống trùng và outbox NCC; trả HTTP 202, KHÔNG gọi NCC trong request, không lộ DB exception.
- `src/lib/smm/live-dispatch.ts` và `src/services/smm/live-checkout.service.ts`: khóa idempotency giờ ràng buộc cả giá quote; tương thích fingerprint cũ **chỉ khi khoản giữ VND khớp** để tránh ghi đúp khi nâng cấp. Status loại đơn QA.
- `src/models/smm-api-key.model.ts`, `src/services/smm/api-key.service.ts`: phạm vi khóa có `read` hoặc thêm `orders.write`, mặc định read kể cả với khóa được phát hành trước khi nâng cấp; cấp khóa ghi phải có IP whitelist và reverse-proxy header tin cậy, giới hạn 20 request/phút.
- `src/trpc/routers/smm.router.ts`, `src/app/smm/api/page.tsx`: cho chủ tài khoản chọn scope khi xoay khóa; màn hình cảnh báo tiền thật và nhận danh sách IP được phép.
- `.env` (trong ZIP, có cờ live nhưng KHÔNG có bí mật thật) và `.env.example`: thêm `SMM_V2_WRITE_API_ENABLED` + `SMM_V2_MAX_ORDER_VND`.
- `tests/smm-p45-v2-live-api.test.mjs`: các negative controls mới cho khóa cũ, form lặp/sai, hạn mức, scope và không gọi NCC trực tiếp; cập nhật 2 bài kiểm thử static P42 cho endpoint đã mở rộng.
- Tài liệu `docs/SMM_P45_V2_LIVE_API.md`, `docs/SMM_P45_WALLET_INTEROP_AUDIT.md`; hướng dẫn triển khai P45 cập nhật.

## Kiểm thử và chưa nghiệm thu

- Kiểm thử offline SMM và Marketplace đạt (xem log của phiên phát hành); quét cú pháp có thể pass dù full TypeScript typecheck chưa chạy.
- `npm ci --offline --include=dev` **không thực hiện được** vì cache thiếu gói `zod-validation-error@4.0.2`. Đây là giới hạn cài dependencies, không được gọi là production build PASS.
- Cần upload ZIP để nhập vào GitHub rồi xác minh workflow Next.js typecheck/build và MongoDB transaction CI trên **đúng commit mã P45.6**; hiện chưa thử API với NCC thật/tiền thật.
- Các bộ phận tính năng còn lại trong 29 chức năng chưa nghiệm thu đầy đủ. **Giữ 0/29 production sign-off**.

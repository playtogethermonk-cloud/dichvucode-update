# VNHOST V4.5.4 + SMM — P18 (Đợt 1/4 trong 11 chức năng còn chưa có mã)

**Ngày:** 2026-11-22. **Nguồn nền:** worktree P17; đã kiểm tra 1.968/1.968 đường dẫn P17 có mặt trước khi phát triển.

## Phạm vi P18

1. **C10**: `SmmReport` tổng hợp chỉ đọc các chỉ số đơn SMM và sổ ví theo 7/30/90 ngày, QA/production phân vùng; theo NCC, thống kê trạng thái, sai lệch journal, ước tính giá vốn/biên cho đơn Completed từ snapshot. Bật qua `SMM_REPORTS_ENABLED=true` chỉ sau kiểm thử staging, mặc định tắt. Phát cảnh báo khi dữ liệu vượt 2.000 đơn; không khẳng định báo cáo kế toán/giá vốn thật.
2. **A09**: Ticket dùng chung VNHOST, template dùng cho draft; ghi chú nội bộ trong collection khác `TicketMessage` và API của khách không truy cập; AI dịch bản nháp chỉ khi admin tích xác nhận, không tự gửi. Bật hai cờ riêng, mặc định tắt.
3. **X03**: Việt/Anh cho các màn hình danh mục SMM, lập batch, trợ lý AI; fallback Việt, localStorage lưu lựa chọn sau hydration. Không thêm middleware route/language toàn VNHOST hoặc thay cấu trúc URL.

## Test thực tế trong phiên

- `node --experimental-strip-types --import ./scripts/smm-native-ts-loader.mjs --test tests/smm-*.test.mjs`: **101/101 đạt** (91 ca P17 và 10 ca mới P18); được dùng thay `tsx` khi môi trường thiếu package.
- `node --test tests/marketplace-*.test.mjs`: **175/175 đạt**.
- `node scripts/marketplace-static-smoke.cjs`: đạt.
- `node scripts/marketplace-parse-check.cjs`: **1.072 tệp TS/TSX**, 0 lỗi cú pháp.
- `tsc --noEmit --skipLibCheck --strict --target es2020 --module esnext --moduleResolution bundler src/lib/smm/core.ts src/lib/smm/report.ts src/lib/smm/i18n.ts src/lib/ticket-admin-tools.ts`: đạt.
- **Đã thử** `tsc --noEmit` toàn dự án nhưng không đạt vì thiếu `node_modules` (bắt đầu bằng `mongoose`, `@types/node`, v.v.). **Chưa** chạy `npm ci`/`npm run build` toàn dự án trong phiên. **Chưa** kiểm thử tích hợp MongoDB replica set, NCC, AI dịch Ticket thật.

## An toàn

- Mọi hành động tài chính và NCC production còn khóa như P17. `SMM_REPORTS_ENABLED`, `TICKET_ADMIN_HELPERS_ENABLED`, `TICKET_ADMIN_TRANSLATE_ENABLED` đều `false` theo mẫu.
- Admin Ticket helper dùng `adminProcedure`, notes collection riêng, AI chỉ nhận bản nháp admin tự chọn; tránh gửi nội dung khách/tài chính qua AI.
- X03 không thay route/API của VNHOST hoặc cách tính tiền.

## Tiến độ (không gộp "có mã" vào "nghiệm thu")

- **0/29** đã nghiệm thu đầy đủ.
- **21/29** đã có mã một phần, cần kiểm thử/hoàn thiện.
- **8/29** chưa có mã theo phạm vi: A10, A11, A12, X04, X05, X06, X07, X08.
- Riêng nhóm **11 chức năng chưa có mã tại P17**: **3/11 đã bắt đầu có mã trong P18**, **8/11 chưa bắt đầu**.

Bảng kiểm đủ 29 mã: `docs/SMM_P18_STATUS_29.md`.

## Hạn chế nghiệm thu

C10 chưa có doanh thu/giá vốn NCC được đối soát; A09 chưa có test AI provider và lưu thực tế; X03 chưa phủ toàn bộ site. P18 chưa phải bản production. ZIP P18 là bản nguồn mới nhất phục vụ phát triển và QA, không phải release đã nghiệm thu.

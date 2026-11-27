# Báo cáo tiến độ P22 — bảo vệ đồng bộ danh mục C02

- Nguồn cơ sở: `VNHOST_V454_SMM_P21_BATCH4_LATEST_SAFE_SOURCE.zip`, bản mã nguồn được sửa trực tiếp trong `worktree`.
- Cập nhật `src/lib/smm/catalog-snapshot.ts`, `src/services/smm/catalog.service.ts`, `src/models/smm-provider.model.ts`, `src/trpc/routers/admin-smm.router.ts` và `src/app/adminPanel/smm/page.tsx`.
- Giới hạn biến mất dịch vụ tối đa 10% trên mỗi lượt; kiểm tra lại trên server, chặn rỗng/trùng/nhập thiếu bất thường, giữ cờ duyệt hiển thị hiện có.
- Bổ sung cơ chế quản lý lease theo token ngẫu nhiên; chỉ chủ lease có quyền giải phóng; kiểm tra lease trước khi ghi và trước khi vô hiệu hóa dịch vụ cũ.
- Thêm `tests/smm-p22-catalog-snapshot.test.mjs` và `scripts/smm-test-resolver.mjs`, `scripts/smm-test-register.mjs` để chạy tests trên Node 22 không cần `node_modules`.
- **Không** thay đổi luồng ví VNHOST, đặt đơn production, NCC add/cancel/refill hay secret.

## Xác nhận đã chạy

- `npm run test:smm:offline`: 146/146 pass.
- `node --test tests/marketplace-*.test.mjs`: 175/175 pass.
- `node scripts/marketplace-static-smoke.cjs`: pass.
- `node scripts/marketplace-parse-check.cjs`: 1.111 TS/TSX, 0 lỗi cú pháp.
- `tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --skipLibCheck src/lib/smm/catalog-snapshot.ts`: pass.

## Chưa thể nghiệm thu

- Chưa chạy `npm ci`, typecheck và Next.js build toàn dự án vì thiếu dependencies.
- Chưa có MongoDB replica set staging và API NCC được phép dùng cho test tích hợp.
- Một lần cập nhật catalog vẫn là nhiều thao tác MongoDB không nguyên tử; ghi lỗi giữa chừng có thể cập nhật một số dòng (không tự xóa hàng loạt dịch vụ cũ). Cần thiết kế staging-generation / transaction hoặc rollback được kiểm thử trước khi đưa production.
- Giới hạn rơi 10% là biện pháp phòng vệ mặc định, không chứng minh catalog NCC là chính xác.

## Đếm tiến độ

| Loại | Số lượng |
|---|---:|
| Tổng chức năng đã chọn | 29 |
| Đã có mã triển khai một phần | 29 |
| Chưa bắt đầu lập trình | 0 |
| Đã nghiệm thu đủ | 0 |
| Còn phải hoàn thiện hoặc nghiệm thu | 29 |

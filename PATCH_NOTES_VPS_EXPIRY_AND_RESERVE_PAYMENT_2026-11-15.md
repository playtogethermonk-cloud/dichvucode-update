# VNHost — VPS Renewal-Only Expiry & Reserve-Then-Charge

Ngày cập nhật: 15/11/2026

## 1. VPS hết hạn: chỉ được gia hạn

Đã đảo lại thay đổi trước đó vốn mở Công cụ quản lý khi VPS hết hạn.

Khi `VpsOrder.status === "expired"` hoặc ngày hết hạn đã qua:

- Cho phép thao tác gia hạn (`5`, `renew`, `renew-vps`) và lấy lựa chọn gia hạn (`renewOptions`, `renewal-options`).
- Chặn đồng bộ trạng thái, danh sách OS, bật/tắt/restart, rebuild OS, báo giá/nâng cấp, chuyển quyền, hủy và các thao tác quản lý VPS khác.
- Backend trả `PRECONDITION_FAILED` với thông báo yêu cầu gia hạn trước khi thực hiện lệnh provider.
- Trang chi tiết khóa nút Đồng bộ, Điều khiển và toàn bộ Công cụ quản lý; nút Gia hạn dịch vụ vẫn dùng được.
- VPS đã hủy/xóa tiếp tục bị khóa.

Files chính:

- `src/services/customer-service-actions.service.ts`
- `src/app/customer/history/vps/dashboard/[id]/VpsDetailClient.tsx`

## 2. Mua VPS: reserve trước, debit sau provider success

Không còn luồng trừ tiền rồi hoàn tiền khi provider từ chối.

### Luồng mới

1. Tính giá, coupon và kiểm tra số dư khả dụng (`money - reservedMoney`).
2. Tạo order/idempotency anchor.
3. Giữ số tiền nguyên tử bằng `reserveBalanceAtomic`: `money` không đổi, `reservedMoney` tăng và số dư khả dụng giảm.
4. Gọi API nhà cung cấp.
5. Nếu provider xác nhận tạo VPS thành công và có mã VPS: chuyển khoản giữ thành debit bằng `consumeBalanceReservationAtomic`, cập nhật payment `paid` và ghi `LogBalance` đúng một lần.
6. Nếu provider từ chối rõ ràng hoặc lỗi xảy ra trước khi gửi create request: release khoản giữ, đánh dấu order `failed` / `not_charged`; không tạo debit log và không tạo refund/credit transaction.
7. Nếu timeout, mất kết nối, HTTP 5xx, HTTP 408/409/425 hoặc provider đã nhận yêu cầu nhưng chưa trả mã VPS: giữ khoản tiền để đối soát, đánh dấu `reconciliation_required`, không tự gửi lại yêu cầu tạo VPS.

### Chống chi tiêu trùng khoản giữ

- Thêm `reservedMoney` và ledger `balanceReservations` vào User.
- Các thao tác trừ ví dùng available balance (`money - reservedMoney`) để không tiêu phần đang giữ.
- Các đường debit hiện có như `deductCredit`, `deductBalanceAtomic`, trừ ví quản trị, reverse invoice và rollback affiliate đã được bảo vệ khỏi khoản đang giữ.
- Ledger giữ khoản trong hồ sơ User được giới hạn: giữ tất cả reservation đang hoạt động và tối đa 100 reservation đã kết thúc gần nhất.
- API tài khoản trả `balance`/`availableBalance`, `totalBalance`, `reservedBalance`. Public user object hiển thị `money` theo số dư khả dụng.
- Queue worker chỉ consume khoản giữ sau khi provider xác nhận tạo VPS; lỗi xác định release, lỗi chưa rõ kết quả giữ lại để đối soát.
- Worker không tự retry lệnh create sau trạng thái `request_started`/`unknown`/`provider_created_payment_pending`.

Files chính:

- `src/models/user.model.ts`
- `src/models/service-order.model.ts`
- `src/services/balance.service.ts`
- `src/services/vps-order.service.ts`
- `src/services/vps-provision.service.ts`
- `src/services/log.service.ts`
- `src/services/admin-user.service.ts`
- `src/services/affiliate.service.ts`
- `src/services/deposit.service.ts`
- `src/services/auth.service.ts`
- `src/app/api/agency/account/balance/route.ts`
- `src/app/api/agency/account/me/route.ts`
- `src/trpc/routers/dashboard.router.ts`
- `docs/agency-hosting-vps-api.md`

## 3. Trạng thái payment mới

- `reservation_pending`: order đã được tạo, đang đồng bộ trạng thái khoản giữ.
- `reserved`: tiền đang được giữ, chưa ghi nợ.
- `release_pending`: provider đã từ chối nhưng cần worker thử release khoản giữ lại.
- `not_charged`: đơn thất bại, không có debit.
- `paid`: provider đã xác nhận tạo VPS và khoản giữ đã chuyển thành debit.
- `refunded`: giữ cho dữ liệu lịch sử/luồng cũ, không dùng cho provider rejection của luồng mới.

## 4. Vận hành và đối soát

- Bật `VPS_PROVISION_WORKER=true` ở tiến trình worker để xử lý queue và tự thử release các reservation `release_pending`.
- Timeout/5xx không được tự động release vì chưa chứng minh provider không tạo VPS.
- Admin cần đối chiếu order ID/provider remote ID với dashboard nhà cung cấp trước khi xử lý thủ công trạng thái `reconciliation_required`.
- Không chạy script reset `reservedMoney` trực tiếp trên production; phải đối soát từng order/reservation trước.

## 5. Kiểm tra đã chạy

- TypeScript `transpileModule` (kiểm tra cú pháp TS/TSX) trên 15 file đã thay đổi: đạt.
- Static assertions cho thứ tự reserve → provider → consume, nhánh provider rejection release/no-refund, nhánh ambiguous giữ reservation, expired backend guard và khóa UI: đạt.
- ZIP integrity (`zip -T`): đạt trên gói bàn giao.
- Full `tsc --noEmit`, ESLint, Next production build và provider/database live test: chưa xác nhận trong môi trường này do chưa cài `node_modules` và không có kết nối staging/provider thật.

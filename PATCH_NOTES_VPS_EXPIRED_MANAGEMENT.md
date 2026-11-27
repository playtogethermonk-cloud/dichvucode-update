# VNHost – Fix công cụ quản lý VPS sau khi hết hạn

Ngày: 15/11/2026

## Vấn đề

Một VPS có thể đã hết thời hạn thanh toán (`VpsOrder.status = expired`) nhưng tài nguyên tại nhà cung cấp vẫn còn và vẫn có thể thao tác. Trước đây giao diện hiển thị trạng thái nguồn từ `info.vps-status` lẫn với trạng thái dịch vụ; backend lại từ chối toàn bộ thao tác thông thường khi đơn có trạng thái `expired`. Vì vậy khách hàng chỉ còn thao tác gia hạn được, còn các công cụ quản lý không dùng được.

## Thay đổi

### 1. Tách trạng thái dịch vụ và trạng thái máy chủ

- `hosting.orderById` trả thêm `serviceStatus` (trạng thái gói dịch vụ trong VNHost) và `providerStatus` (trạng thái máy tại nhà cung cấp).
- Trả thêm `expiryDate` riêng; không dùng `createdAt` thay thế ngày hết hạn khi không có thông tin expiry thực.
- Trang VPS ưu tiên trạng thái hết hạn của thuê bao khi hiển thị badge, nhưng đọc trạng thái provider riêng để quyết định nút Start/Stop/Restart.
- Nhận diện các định dạng ngày `YYYY-MM-DD`, `DD-MM-YYYY` và giá trị thời gian đầy đủ.

### 2. Cho phép công cụ quản lý sau khi hết hạn

Với VPS chưa bị hủy/xóa vĩnh viễn và vẫn có định danh tài nguyên provider, khách hàng có thể tiếp tục gọi:

- Start / Stop / Restart
- Lấy danh sách OS và Rebuild OS
- Nâng cấp CPU / RAM / Disk
- Chuyển quyền VPS
- Hủy VPS
- Đồng bộ trạng thái

Backend không còn chặn chỉ vì `status = expired`. Nhà cung cấp vẫn là nguồn quyết định cuối cùng: nếu VPS đã bị suspend/thu hồi hoặc provider không cho phép thao tác, hệ thống trả lỗi từ provider.

Các trạng thái `cancelled`, `cancel`, `deleted` vẫn bị chặn đối với thao tác không phù hợp.

### 3. An toàn trạng thái thanh toán

- Lệnh Start thành công trên VPS hết hạn chỉ cập nhật `info.vps-status`; không đổi `VpsOrder.status` từ `expired` về `active`.
- Lúc đọc chi tiết và đồng bộ với provider, trạng thái provider `running/on` không được biến một thuê bao đã `expired` thành gói đã thanh toán `active`.
- Nâng cấp tài nguyên trên đơn đã hết hạn được tính theo toàn bộ chu kỳ thanh toán hiện tại, không dùng số ngày còn lại âm hoặc mức phí gần bằng 0.
- Nếu provider từ chối nâng cấp rõ ràng, cơ chế hoàn tiền hiện tại tiếp tục áp dụng. Nếu timeout/5xx khiến kết quả không xác định, tiền tiếp tục được giữ để đối soát theo logic sẵn có.

## File thay đổi

- `src/app/customer/history/vps/dashboard/[id]/VpsDetailClient.tsx`
- `src/trpc/routers/hosting.router.ts`
- `src/services/customer-service-actions.service.ts`

## Kiểm tra

- TypeScript/TSX transpile syntax: đạt cho cả 3 file thay đổi.
- Full `tsc --noEmit`: không thể kết luận do source ZIP không có `node_modules`; compiler báo thiếu `mongoose`, `react`, `next`, `@tanstack/react-query`, type definitions và nhiều dependency khác trên toàn dự án.
- Chưa kiểm thử provider live, vì cần VPS đang hết hạn còn tồn tại tại CloudNest/VNCloud/H2Cloud và quyền truy cập nhà cung cấp.

## Lưu ý triển khai

Sau khi đưa source lên staging, kiểm tra VPS test có `status=expired`, `remoteId` tồn tại và IP đã cấp:

1. Mở trang chi tiết VPS Platinum.
2. Kiểm tra badge hiển thị `Hết hạn`, nhưng Start/Stop/Restart và các thẻ Công cụ quản lý vẫn bật.
3. Thử truy vấn OS list, rebuild, transfer và cancel trên VPS thử nghiệm phù hợp.
4. Thử nâng cấp với số dư đủ; đối chiếu số tiền là một chu kỳ đầy đủ.
5. Xác nhận thao tác Start không đổi trạng thái thuê bao từ `expired` về `active`.
6. Xác nhận VPS đã `cancelled/deleted` vẫn không thể tiếp tục thao tác.

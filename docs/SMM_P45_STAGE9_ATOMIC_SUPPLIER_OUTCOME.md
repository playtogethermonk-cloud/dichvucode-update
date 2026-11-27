# P45.9 — Atomic supplier outcome và xử lý race

## Sự cố được phòng ngừa

Trước P45.9, sau HTTP `add` công việc ghi kết quả có hai lần write không cùng transaction: phiếu NCC `CLAIMED → UNKNOWN/UPSTREAM_ACCEPTED`, rồi đơn `SUBMITTING → UNKNOWN_UPSTREAM` hoặc ghi mã NCC. Khi process chết hoặc admin duyệt giữa hai lần write, hai record có thể không đồng nhất. Điều này gây kẹt khoản giữ hoặc tạo khó khăn khi đối soát NCC.

## Cơ chế mới

`src/services/smm/live-checkout.service.ts` có `persistLiveSmmSupplierOutcome`:

- Nhận chính xác `_id` phiếu, `_id` đơn và `claimToken` đã được lưu bền vững trước khi gọi NCC.
- Mở `session.withTransaction` (`snapshot` + `majority`), kiểm tra phiếu vẫn `CLAIMED`, đơn vẫn `SUBMITTING`, không có mã NCC, đúng chủ sở hữu/provider.
- Khi trả `UNKNOWN`: cập nhật phiếu `UNKNOWN`, ghi reason, đơn `UNKNOWN_UPSTREAM`, `pollPausedForReview=true`.
- Khi trả ID NCC xác định: cập nhật phiếu `UPSTREAM_ACCEPTED`, cùng mã NCC ở đơn; sau transaction mới gọi quyết toán CAPTURE trong transaction **khác**.
- Nếu ID NCC trùng với đơn khác, unique index trên provider/order ID làm rollback. Giữ `CLAIMED` và tiền đang RESERVE để hai admin xác minh; không gửi lại NCC.
- Nếu admin vừa duyệt hoặc thay đổi trạng thái, điều kiện claim/order không khớp thì từ chối ghi đè. Không có lệnh gọi NCC nào trong transaction.

## Kiểm thử

`tests/smm-p45-atomic-supplier-outcome.test.mjs` kiểm tra tĩnh các tính chất không có HTTP trong transaction và chỉ ghi một lần. `scripts/smm-p45-wallet-interop-ci.ts` sử dụng **MongoDB rs0 cô lập**, giả lập phản hồi NCC bằng dữ liệu trong script, rồi kiểm tra rollback ở mã trùng, bất biến tiền, chặn replay. Tuyệt đối không chạy script này trên MongoDB production và không coi là chứng minh NCC thật.

## Trường hợp cần quản trị viên

Nếu phiếu `CLAIMED` tồn tại lâu, không thể tự coi NCC đã từ chối: có thể request đã được NCC xử lý. Quản trị viên cần bằng chứng NCC và dùng quy trình UNKNOWN **hai admin độc lập**, không gửi lệnh `add` lại. Trường hợp `UPSTREAM_ACCEPTED` cần xử lý tiếp quyết toán bằng cùng mã NCC, không gửi thêm HTTP `add`.

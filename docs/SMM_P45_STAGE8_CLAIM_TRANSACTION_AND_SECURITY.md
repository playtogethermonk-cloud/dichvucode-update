# P45.8 — Gửi NCC nguyên tử và cổng bảo mật production

## Lỗi đã chặn

P45.7 đã `findOneAndUpdate` trên outbox để chuyển `PENDING -> CLAIMED`, **sau đó mới** `findOneAndUpdate` trên order `RESERVED -> SUBMITTING`. Nếu process chết giữa hai write, outbox `CLAIMED` trong khi order `RESERVED`. Review P45.3 chỉ xem `SUBMITTING`/`UNKNOWN_UPSTREAM`, dẫn tới khoản giữ có nguy cơ nằm ngoài quy trình đối soát.

P45.8 dùng một `session.withTransaction` cho cả hai write **và chứng cứ ví/RESERVE trước khi commit**. Nếu thiếu order, ví giữ tiền hoặc chứng cứ RESERVE hợp lệ, outbox được chuyển sang **QUARANTINED trong cùng transaction**, giữ nguyên đơn/ví, không gửi NCC; admin thấy nó trong liveExceptions. Nhờ vậy không làm tắc toàn bộ hàng chờ. Nếu write CAS hợp lệ thất bại do race, toàn bộ transaction rollback. Không gọi NCC khi giao dịch DB còn mở. Sau commit, worker vẫn không retry `add` đã CLAIMED/UNKNOWN.

## Kiểm thử trên MongoDB thật

Workflow `.github/workflows/smm-p37-ephemeral-replica-set.yml` dùng một MongoDB 7 replica set `rs0` chỉ trên loopback với fixture giả. Chạy `npm run smm:ci:wallet-interop` bằng đúng URI và ACK chỉ dành cho CI. Test:

1. Giữ tiền và hạch toán hạn mức API trong cùng transaction; replay không nhân đôi đơn/hạn mức.
2. Không đủ tiền thì rollback hạn mức/order/outbox.
3. SMM reserve đua với `deductCredit` VNHOST; không thể tổng cộng vượt ví khả dụng.
4. Claim outbox và order trong transaction; cả hai trạng thái cùng chuyển.
5. Giả lập NCC đã chấp nhận bằng **bản ghi synthetic trực tiếp**, rồi gọi **mã settlement production** để CAPTURE tiền ví giả và ghi `LogBalance` một lần.
6. Chứng cứ RESERVE sai hoặc thiếu order phải **cách ly intent riêng lẻ**, giữ nguyên order/ví, không gọi NCC và không làm tắc hàng chờ.

Test **không chứng minh NCC thật đã nhận đơn**, và không chứng minh toàn bộ luồng MongoDB/P45 nếu chưa chạy trên CI của mã P45.8.

## Phụ thuộc cần nâng cấp

Audit GitHub Actions 45339404600 xác nhận `next` critical, `nodemailer`, `postcss`, `sharp` high trong `npm audit --omit=dev`. Nhóm này cần được cập nhật tương thích với `next build` và kiểm thử lại trước production sign-off. Workflow audit độc lập tạo ra bản ứng viên `npm install ... --package-lock-only`, **không ghi mã vào main**, và kiểm tra riêng trước khi đưa bản nâng cấp vào ZIP.

## Cổng nghiệm thu

- Không chỉ có tests offline: bắt buộc `npm ci`, `typecheck`, `lint`, `next build` trên source mới, MongoDB isolated transaction CI có receipt, audit CVE, sau đó mới NCC staging/sandbox thật.
- Chỉ chạy migration index khi có backup, đúng replica set, đúng danh sách NCC, token worker và kiểm soát quyền admin.
- Bất kỳ trạng thái NCC không rõ hoặc claim đã qua nhưng chưa có xác minh đều phải đối soát, tuyệt đối không tự gửi lại hay hoàn tiền dựa trên suy đoán.


## Cập nhật bảo mật dependencies P45.8

- `next`/`eslint-config-next` lên `16.4.6`, `nodemailer` lên `10.6.1`, `@simplewebauthn/server` lên `13.3.3`; `shadcn` chuyển sang devDependencies.
- Audit production ứng viên trong GitHub run `45340901946`: **0 CVE**; toàn bộ cả dev còn **10 moderate** (cần xử lý tiếp).
- Sửa `server.ts` RequestHandler không cast URL thủ công, sửa chuẩn hóa publicKey WebAuthn thành `Uint8Array<ArrayBuffer>`.
- Candidate kiểm tra trên P44; P45.8 chưa qua typecheck/build CI hoặc giao dịch NCC thật. Đừng dùng audit của P44 thay cho nghiệm thu P45.8.

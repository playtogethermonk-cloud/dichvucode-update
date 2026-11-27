# VNHOST V4.5.4 + SMMPANEL2 — P45 bước 4: quyết toán/hoàn tiền LIVE sau CAPTURE

**Bản phát hành mã nguồn đang triển khai, CHƯA chứng nhận production.** Lũy kế từ P45 bước 3, bao gồm `.env` mới với cờ production được cấu hình, nhưng KHÔNG có JWT/NCC key/MongoDB secrets thật. Không nên vận hành với tiền khách hàng trước khi thực hiện đầy đủ các bài kiểm thử và kiểm toán dưới đây.

## Đã triển khai

1. `src/lib/smm/live-terminal-settlement.ts`: xác nhận trạng thái NCC cuối `COMPLETED`, `PARTIAL`, `CANCELED`, `FAILED`, ánh xạ thành trạng thái đơn VNHOST; kiểm tra mức hoàn từ số tiền **đã CAPTURE** chứ không từ giá NCC chưa đối soát. `COMPLETED` hoàn 0, `PARTIAL` hoàn >0 và <số đã thu, `CANCELED`/`FAILED` hoàn đầy đủ. Không giải ngân chỉ dựa trên status NCC.
2. `src/models/smm-live-terminal-review.model.ts`: mỗi đơn chỉ có **một** hồ sơ terminal, khóa `orderId` unique, chứng cứ NCC/quan sát, số hoàn, admin đề xuất và admin duyệt riêng biệt; bằng chứng không được sửa sau khi tạo.
3. `src/services/smm/live-terminal-settlement.service.ts`: hai admin VNHOST hợp lệ có quyền `orders.review`, độc lập, duyệt cùng fingerprint bao gồm order, NCC, observation ID và hash, khoản hoàn, mã hồ sơ NCC. Đối chiếu **duy nhất** `RESERVE` + `CAPTURE` và `LogBalance` CAPTURE, chứng cứ NCC mới nhất, outbox `SETTLED`, khoản giữ đã consumed, ví đang hợp lệ và không có REFUND trước đó. Phê duyệt thay đổi `User.money`, ghi `SmmWalletOperation REFUND`, ghi `LogBalance`, cập nhật đơn và hồ sơ trong **cùng transaction snapshot/majority**. Nếu không hoàn tiền (COMPLETED), chỉ cập nhật trạng thái đơn, không tạo log tiền 0 giả. Không gửi NCC HTTP hoặc lệnh `add`/`cancel`/`refill` trong thủ tục tài chính.
4. `src/trpc/routers/admin-smm.router.ts` và `/adminPanel/smm/reconciliation`: form tạo/duyệt hồ sơ kết quả cuối, chọn observation từ lịch sử, kiểm tra quyền server-side, chống nhập tràn số.
5. `scripts/smm-p45-create-live-indexes.ts`: tạo unique index mới `smm_live_terminal_reviews(orderId)` sau backup/ACK; tuyệt đối không tự tạo index trong request người dùng.
6. `.env` và `.env.example`: cờ riêng `SMM_LIVE_TERMINAL_SETTLEMENT_ENABLED`, production ZIP đặt true theo yêu cầu phát hành; `.env.example` đặt false theo nguyên tắc mặc định an toàn.
7. `tests/smm-p45-live-terminal-refund.test.mjs`: 10 kiểm thử pure/static về trạng thái NCC, sai số tiền, sổ CAPTURE, LogBalance, fingerprint, cờ bảo mật và API admin.

## Kiểm thử đã thực hiện tại môi trường này

- `npm run test:smm:offline`: **377/377 PASS**.
- `npm run test:marketplace`: **175/175 PASS**.
- `node scripts/marketplace-parse-check.cjs`: **1.156 source TS/TSX**, không có lỗi parse (đây **không phải** semantic TypeScript typecheck).
- Kiểm tra ZIP và checksum SHA-256; source-only preflight khi đã loại `.env`.

**Chưa thể xác nhận:** `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build` cho P45.4 vì môi trường hiện không có dependencies; repository GitHub chưa nhập P45 source. Bài kiểm thử MongoDB replica set P44 chỉ dùng giao dịch QA giả, không thay thế stress/rollback thử luồng tiền live P45.4. Không có NCC/sandbox thật hoặc kết quả đối chiếu ví khách hàng thật.

## Điều kiện bắt buộc trước vận hành production

- Backup và thử restore MongoDB, kiểm tra unique index/transaction trên replica set thật, kiểm chứng `SMM_LIVE_TERMINAL_SETTLEMENT_ENABLED=true` sau khi CI và migration thành công. Cấu hình secrets qua biến môi trường ngoài GitHub.
- Kiểm toán **mọi** đường chi tiêu ví VNHOST khác nhằm bảo đảm `User.money - reservedMoney` là số dư khả dụng; nếu luồng Hosting/Marketplace/VPS trừ quá khoản giữ của SMM thì production vẫn có nguy cơ mất tiền dù P45 giữ tiền đúng.
- Bài test thực tế ít nhất một đơn cho mỗi kết quả `COMPLETED` (0 hoàn), `PARTIAL` (hoàn một phần), `CANCELED`/`FAILED` (hoàn toàn bộ), đồng thời chứng minh NCC hoàn tiền tương ứng hoặc hồ sơ doanh nghiệp tự chịu phần chênh.
- Kiểm thử MongoDB hai admin cùng duyệt cạnh tranh, admin tự duyệt, hai mã chứng cứ khác nhau, mất kết nối sau debit/credit, lỗi giữa `$inc User.money` với `LogBalance` và rollback toàn transaction.
- Theo dõi các đơn UNKNOWN sau gửi NCC; tuyệt đối không coi timeout là bằng chứng NCC chưa nhận đơn. Không tự mở lại polling sau khi đơn chuyển terminal.
- Quy trình P45.4 chỉ xử lý **một lần quyết toán terminal mỗi đơn**. Nếu NCC lại đổi trạng thái hoặc phát sinh khoản hoàn thứ hai, phải có quy trình nâng cấp/reconciliation độc lập; không ghi REFUND lần hai theo suy đoán.
- API SMMv2 ghi, cancel/refill live, dripfeed, bulk, child panel và các tính năng mở rộng vẫn cần làm thêm và nghiệm thu; không thể xác nhận đủ 29/29 production chỉ với giai đoạn này.

**Tiến độ nghiệp vụ:** 29/29 có mã ở mức khác nhau, **0/29 đã được nghiệm thu production đầu-cuối**. Bước tiếp theo là CI thực tế trên GitHub (sau khi nhập ZIP), kiểm thử transaction live replica set + NCC sandbox, giảm cảnh báo/vulnerabilities, hoàn thiện hậu mãi tự động và các chức năng mở rộng.

# VNHOST V4.5.4 + SMM – nhật ký thi công thực tế (tiếp tục sau P1)

**Trạng thái:** ĐANG TRIỂN KHAI; **KHÔNG zip**, KHÔNG deploy, KHÔNG chạm nguồn ZIP gốc. Mã ở `/mnt/data/vnhost_smm_implementation/worktree`.

## Kiểm kê đúng tình trạng đầu vào

Bản code có thể khôi phục trước lượt này chỉ là `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip`, có P0/P1: nhà cung cấp, catalog, giá báo, admin catalog. Các cập nhật hội thoại sau bản ZIP đó từng nhắc đến worker, API đại lý, AI, Child Panel, Ticket và Coupon nhưng **không có file nguồn tương ứng trong bản có thể khôi phục**. Vì vậy, không tính chúng là đã triển khai xong.

## Mã đã bổ sung trong lượt thi công này

1. **A08/Coupon – mới một phần**: Thêm `scope=smm` vào chính model/service/admin giao diện Coupon VNHOST; không tạo bảng Coupon riêng. Quote có thể áp dụng mã dành riêng cho SMM, **không cho phép mã scope=all cũ**. Việc dùng/hoàn lượt Coupon trong đơn test cùng transaction với ví/đơn. Affiliate chưa tích hợp. Hoàn toàn bộ sau CAPTURE/CANCELED cũng trả lượt Coupon trong cùng transaction.
2. **C05 – lõi thử nghiệm**: `checkout.service.ts` viết luồng giữ `reservedMoney`, tạo đơn idempotent theo `(userId, clientIdempotencyKey)`, snapshot giá, CouponUsed, SmmWalletOperation, SmmJob trong **MongoDB transaction**. Khách hủy trước khi submit được giải phóng tiền và trả lượt Coupon đúng một lần. Không có gọi NCC.
3. **C06 – mô phỏng đối soát tài chính**: `settlement.service.ts` có thao tác giả lập NCC nhận đơn, ghi nợ từ khoản giữ và hoàn thành/hoàn đủ/Partial trong transaction, `LogBalance` ghi cùng transaction. Giảm rủi ro hoàn lặp bằng trạng thái kết thúc và khóa `businessKey`. Chưa có poll status/worker NCC thật.
4. **A05/C03 – đã có nền tảng giá theo hạng**: Hai model `SmmPriceTier` và `SmmUserTier`, các hạng `STANDARD/VIP/CTV/AGENCY`; markup NCC/tier cấu hình bằng admin, hạng của khách tách khỏi điểm thưởng, xác thực và role VNHOST. Một chính sách giá áp dụng cho danh mục, báo giá, Coupon và giao dịch test; snapshot tier trong SmmOrder.
5. **C08 – bổ sung**: Admin SMM xem đơn gần đây, thao tác mô phỏng CAPTURE/COMPLETE/PARTIAL/CANCELED nếu đúng chế độ test, có thể chỉnh bảng giá và hạng khách.
6. **C10 – bản báo cáo tạm**: Tổng hợp đơn, tiền đang giữ, tiền ghi nợ ròng, giá vốn NCC và chênh lệch *ước tính*. Chỉ đọc 1.000 đơn gần nhất và không phải dữ liệu kế toán đã đối soát NCC.
7. **C04 – bổ sung**: Trang `/smm` hiển thị quote coupon và đơn của chính khách. Nút mua **vẫn khóa** cho production, không có gửi đơn thật.
8. **Kiểm thử**: `tests/smm-checkout-rules.test.mjs`, `tests/smm-settlement.test.mjs`, bổ sung test tier và test static. **20/20 test logic/tĩnh đạt**, chưa có integration test MongoDB. Script `scripts/smm-db-preflight.ts` kiểm tra DB test Replica Set và unique indexes (read-only, chưa chạy do thiếu môi trường).

## Khóa an toàn – quan trọng

- Live checkout vẫn bị khóa **vô điều kiện**, kể cả `SMM_MODE=live`. Adapter NCC vẫn chỉ hỗ trợ read actions; không có luồng `add` nào được kích hoạt.
- `createTestOrder`, `cancelTestOrder`, `simulateCapture` và `simulateTerminal` chỉ có thể xử lý dữ liệu khi đồng thời đạt các điều kiện:
  - `SMM_MODE=mock`
  - `NODE_ENV=development` hoặc `test` (không phải production)
  - `SMM_TEST_CHECKOUT_ACK=I_ACCEPT_TEST_WALLET_MUTATIONS`
  - **Tên database MongoDB thực tế** khớp `smm_*_test`, ví dụ `smm_qa_test`
- Các thao tác trong điều kiện trên **vẫn thay đổi số dư thực trong database được trỏ tới**, do đó CHỈ chạy trên bản sao DB thử nghiệm có tài khoản giả lập, tuyệt đối không dùng tài khoản/balance production.
- Giao diện khách chỉ cho phép xem báo giá; QA cần gọi mutation bằng client thử nghiệm, không có nút mua.
- Chưa thử transaction DB thật, không bảo đảm hệ thống giữ tiền/hoàn tiền hoạt động production; chưa chạy `npm run typecheck`, `npm run build`, kiểm thử integration hoặc kiểm thử hồi quy đầy đủ vì chưa có node_modules / môi trường MongoDB thử nghiệm.

## Lệnh cần chạy trong môi trường đã cài gói

```bash
npm ci
npm run test:smm
npm run db:preflight:smm
npm run typecheck
npm run build
```

Chỉ chạy `db:preflight:smm` với MongoDB replica set **thử nghiệm**, sau khi tạo index đúng cách trong môi trường staging. Preflight không tạo index; nó fail nếu thiếu index để bảo vệ `idempotency`.

## Các mốc chưa hoàn thành, không được coi là 100%

- **C01/C02/C03/C04/C05/C06/C08/C10, A05/A08, X02**: mới một phần hoặc test-only.
- **C07/C09, A01–A04, A06–A07, A09–A12, X03–X08**: chưa được chứng minh hoàn thành bởi source tree đang có.
- X01: cố ý không triển khai theo yêu cầu.
- Chưa xử lý Refund/Refill thật, API SMMv2 cho đại lý, Child Panel isolation, token scopes, cron/queue production, tích hợp email/Telegram, AI, RBAC, import dữ liệu thật.

**Tiếp tục đúng thứ tự:** test MongoDB tài chính và lock/idempotency → worker NCC/read status/hủy/refill → REST API đại lý có scope riêng → lịch/dripfeed/bulk → các chức năng còn lại. Chỉ đóng ZIP mới sau khi 29 mục có code, integration test, typecheck/build, kiểm thử hồi quy và nghiệm thu đầy đủ.

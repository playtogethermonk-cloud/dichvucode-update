# P45.7 — Hạn mức chi tiêu đại lý và kiểm thử tranh chấp ví VNHOST

Ngày: 2026-11-24. Đây là mã nguồn **chưa nghiệm thu production**.

## Cải tiến đã có mã

1. API SMMv2 `action=add` dành cho khóa có `orders.write` được áp thêm `SMM_V2_MAX_DAILY_VND` (mặc định `5000000` VND) **cho mỗi tài khoản trên mỗi ngày UTC**. Hạn mức mỗi đơn `SMM_V2_MAX_ORDER_VND` vẫn độc lập.
2. Mỗi đơn mới làm tăng `smm_api_spend_windows.spentVnd` và `orderCount` **trong cùng transaction** giữ tiền và tạo `SmmOrder`, bút toán `RESERVE`, `SmmLiveDispatch`. Transaction thất bại phải rollback bộ đếm. Retry trùng `request_id` không tính tiền lần hai. Khoản tiền đã hoàn/hủy vẫn tính vào chi tiêu của ngày đặt đơn (giới hạn hành vi đặt mua, không phải số dư hiện thời).
3. Để không bị vượt hạn mức dưới nhiều worker, bắt buộc MongoDB unique index `{userId:1, dayStart:1}`. Mã checkout từ chối giao dịch API ghi nếu thiếu index. Index cần được tạo thông qua lệnh migration **sau backup**. Với người dùng mua qua UI, tham số quota API không được truyền và không thay đổi checkout hiện có.
4. Checkout từ chối mọi thao tác tài chính nếu thiếu unique partial index `{providerId:1, upstreamOrderId:1}` chống hai đơn dùng chung mã NCC. Worker từ chối gửi nếu mã dịch vụ NCC đã bị đổi sau khi tạo phiếu outbox.
5. Script `scripts/smm-p45-wallet-interop-ci.ts` tạo fixture giả trên một DB MongoDB replica set độc lập ở `127.0.0.1`; gọi service giữ tiền production thật và `deductCredit` của VNHOST trong cuộc đua cùng ví. **Không gọi NCC, không tạo tiền thật và không đụng production.** Script yêu cầu ACK và URI tuyệt đối, từ chối bất kỳ DB đã có dữ liệu, không gọi `dropDatabase`.

## Thiết lập vận hành

- `SMM_V2_MAX_ORDER_VND=1000000`: trần mỗi đơn API.
- `SMM_V2_MAX_DAILY_VND=5000000`: trần tổng tiền **đã đặt** API trong mỗi ngày UTC. Không reset khi hoàn tiền. Đặt trần phù hợp chính sách đại lý.
- `SMM_V2_WRITE_API_ENABLED=true`: chỉ thực sự mở khi SMM checkout/send được cấu hình, API key được cấp `orders.write`, danh sách IP được proxy tin cậy xác nhận.
- Lệnh migration: `SMM_P45_INDEX_ACK=BACKUP_CONFIRMED_P45 npm exec -- tsx scripts/smm-p45-create-live-indexes.ts --apply-indexes`. Lệnh này chỉ chạy khi `NODE_ENV=production`, `SMM_MODE=live`, MongoDB replica set và có backup/xác nhận. **Không chạy tự động khi start/build.**
- Tài khoản có khóa API cũ vẫn chỉ đọc; quota mới không cấp thêm quyền cho ai.

## Ma trận kiểm thử

| Trường hợp | Điều kiện thành công |
|---|---|
| Retry cùng `request_id` | Một order, một RESERVE, một outbox, một khoản chi trong ngày |
| Retry cùng key nhưng khác link | Bị từ chối; không đổi ví hay hạn mức |
| Đơn mới vượt hạn mức ngày | Bị từ chối, không tạo order/outbox |
| Ví thiếu tiền sau khi tăng quota trong transaction | Toàn bộ quota/order/RESERVE/outbox rollback |
| SMM giữ tiền cùng lúc VNHOST `deductCredit` | Không thể cả hai cùng thành công nếu tổng yêu cầu vượt số dư ban đầu |
| Mã NCC bị gán trùng | Chỉ giao dịch khi unique index NCC hiện diện |
| Mã dịch vụ NCC đổi sau khi đặt | Worker không gửi lệnh sai mapping |
| Kết nối DB ngoài rs0 local hoặc DB có dữ liệu | CI smoke từ chối trước khi ghi |

## CI và giới hạn

- `npm run test:smm:offline` và `npm run test:marketplace` kiểm tra phần thuần và hồi quy; **không thay thế** MongoDB live transaction test.
- `npm run smm:ci:wallet-interop`: **chỉ** workflow chạy khi đã khởi tạo local `rs0` và truyền đúng URI `mongodb://127.0.0.1:27017/vnhost_smm_p45_wallet_ci?replicaSet=rs0&directConnection=true`, `SMM_P45_WALLET_INTEROP_CI_ACK=ISOLATED_P45_WALLET_RS0_CI_ONLY`, `SMM_PROVIDER_HOST_ALLOWLIST=ci-only.invalid`, worker secret CI, `NODE_ENV=production` và các cờ live yêu cầu. Không cần API key NCC thật.
- Chưa có bằng chứng chạy script MongoDB P45.7, `next build` P45.7, giao dịch NCC thật hay rà soát đầy đủ các luồng VNHOST khác trong phiên này. Các cảnh báo lỗ hổng dependencies từ P44 vẫn cần xử lý và kiểm tra lại bằng `npm audit` trên CI có kết nối mạng.
- **29/29 chức năng vẫn chờ nghiệm thu production đầy đủ**. Không tuyên bố hệ thống an toàn sử dụng tiền thật cho tới khi đạt cổng nghiệm thu và đối soát dữ liệu thực tế.

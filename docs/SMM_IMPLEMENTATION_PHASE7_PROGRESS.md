# VNHOST V4.5.4 × SMMPANEL2 — Phase 7: mã nguồn đang tồn tại

Ngày ghi nhận: 2026-11-21. **KHÔNG ZIP, KHÔNG deploy, CHƯA hoàn tất 29/29 mục.**

Đường dẫn worktree: `/mnt/data/vnhost_smm_implementation/worktree/`. Toàn bộ thay đổi trong lần triển khai này được ghi trực tiếp tại đây, đối chiếu với baseline `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip`. Không có dữ liệu/secret production nào được đưa vào mã mới.

## 1. C07: tiếp nhận yêu cầu hủy / Refill nội bộ, không gọi NCC

- `src/lib/smm/aftercare.ts`: xác định điều kiện gửi yêu cầu hủy (Processing/Submitting) và Refill (Completed/Partial); phải có mã đơn NCC, dịch vụ cho phép, không phải child của batch. Không cho xử lý đơn ở trạng thái upstream mơ hồ.
- `SmmAftercareRequest`: mỗi đơn chỉ có **tối đa một yêu cầu cho từng loại** (unique index `{orderId,kind}`). Trạng thái `PENDING`, `ACKNOWLEDGED`, `DECLINED`, ghi chú admin/ID người xử lý/thời gian; không cập nhật trạng thái NCC.
- Chủ tài khoản có thể gửi/xem tại `/smm/requests`. Route tRPC kiểm tra `userId`, có rate limit. Admin xem và tiếp nhận/từ chối trên `/adminPanel/smm`, với ghi chú bắt buộc.
- **ACKNOWLEDGED chỉ là admin tiếp nhận xử lý thủ công, không có nghĩa NCC đã chấp nhận.** Chưa có API gửi `cancel`/`refill`, chưa có poll `refill_status`, chưa có job gửi hậu mãi.

## 2. C09: SMMv2 status nhiều đơn (đọc, không ghi)

- `POST /api/v2`: thêm `action=status&orders=id1,id2,...` (tối đa 50 mã hex 24 ký tự, không trùng), trả map trạng thái từng mã. Hỗ trợ song song với `order=id` cho một đơn.
- Chặn tham số lạ, lặp tham số, vừa `order` vừa `orders`, danh sách sai/ quá giới hạn.
- Chỉ truy vấn `SmmOrder.find` có **cả userId** của khóa SMM riêng. Mã không có/thuộc người khác trả `Không tìm thấy đơn hàng` như nhau; không tiết lộ dữ liệu khách khác.
- Giữ nguyên các action `services`, `balance`; `add`, `cancel`, `refill`, `refill_status` vẫn bị từ chối. Chưa có numeric aliases, chưa tương thích đầy đủ SMMv2.
- Tài liệu `docs/SMM_API_V2_READONLY.md` đã được sửa lại theo **code đang tồn tại**, thay vì cấu hình cũ trong báo cáo Phase 4.

## 3. C10: snapshot vận hành, **không phải báo cáo lợi nhuận**

- `src/services/smm/report.service.ts` tổng hợp số đơn, số tiền đang giữ, đã ghi nợ, đã hoàn, hậu mãi đang chờ; chỉ đọc.
- Admin xem trên `/adminPanel/smm` với nhãn **chưa đối soát**; số liệu này không phải doanh thu kế toán/lợi nhuận do thiếu giá vốn bất biến từng đơn và đối soát NCC. Các cờ `accountingCertified=false`, `profitAvailable=false` được trả tường minh.

## 4. C05/C06: mô phỏng quyết toán trên database thử nghiệm

- `src/lib/smm/qa-settlement.ts`: công thức hoàn tiền integer/BigInt cho `COMPLETED` (0), `CANCELED` (toàn bộ), `PARTIAL` (giá trị chưa giao = charge - ceil(charge × delivered/quantity)).
- `qaCaptureSmmBatchChild`: chỉ với child ở `RESERVED` và job `HELD` **đến hạn**; chuyển `reservedMoney → money - charge`, ghi `CAPTURE`, `LogBalance`, cập nhật order `PROCESSING` và job `DONE` trong **cùng MongoDB transaction**.
- `qaSettleSmmBatchChild`: chỉ từ `PROCESSING` sang `COMPLETED`, `PARTIAL`, `CANCELED`; hoàn tiền nếu cần với `REFUND`, `LogBalance` và trạng thái order trong **cùng transaction**. Chống xử lý trùng; kiểm tra ledger trước khi trả idempotent; lưu `qaRemains` để ngăn một đơn `Partial` cùng tiền hoàn nhưng khác số lượng.
- Admin có các nút QA khi đúng cờ thử nghiệm. Không phát sinh gọi NCC, không gắn dispatcher tự động.
- **Khóa bắt buộc:** `NODE_ENV=development|test`, `SMM_MODE=mock`, `SMM_TEST_BATCH_ENABLED=true`, `SMM_TEST_CHECKOUT_ACK=I_ACCEPT_TEST_WALLET_MUTATIONS`, và DB phải khớp `smm_*_test`. Kiểm tra cờ trước kết nối và tên database sau kết nối. Không thể dùng ở production.
- **Lưu ý chưa nghiệm thu:** chưa có MongoDB replica-set QA để thử rollback/race đồng thời; code không bảo đảm được chức năng live chỉ bằng test logic/tĩnh. Batch đã capture một child thì hủy toàn bộ batch sẽ bị từ chối, cần quy trình xử lý child riêng trong bản phát hành live.

## 5. Index và kiểm thử

- `scripts/smm-db-preflight.ts` bổ sung kiểm tra index unique `{orderId,kind}` trên collection aftercare; preflight vẫn **chỉ đọc**, không tự tạo index.
- `node --experimental-strip-types --test tests/smm-*.test.mjs`: **35/35 PASS**.
- `node --test tests/marketplace-*.test.mjs`: **175/175 PASS**.
- `node scripts/marketplace-static-smoke.cjs`: **PASS**.
- `node scripts/marketplace-parse-check.cjs`: **1.030 file TS/TSX, không có lỗi parse**.
- **Chưa chạy/không thể xác nhận:** `npm run typecheck`, `npm run build`, preflight MongoDB thử nghiệm, transaction integration test, NCC integration test; worktree không có `node_modules` và không có DB/NCC thật trong phiên. Cần xác nhận CI khi có dependencies.

## 6. Chưa hoàn thành 100% kế hoạch

Trong 29 mục: C07 chỉ có hàng đợi yêu cầu nội bộ; C09 API chỉ đọc; C10 chỉ thống kê nội bộ; C05/C06 mới có mô phỏng tài chính, **không có live dispatch/settlement**. Các phần còn lại (coupon/affiliate, pricing tiers, AI, thông báo, migration MySQL, Child Panel, RBAC, session, menu/theme, UTM, i18n, v.v.) vẫn chưa nghiệm thu khi thiếu mã hoặc thử nghiệm tương ứng. **Không đánh dấu các chức năng này hoàn thành.**

### Rào chắn trước sản xuất

1. Cài dependency và chạy typecheck, build, tests trong CI.
2. Test tài chính trên MongoDB replica set cách ly: đồng thời 2 capture/refund/cancel, retry lỗi giữa transaction, amount/ledger/LogBalance nhất quán; ensure unique indexes, so sánh balance trước/sau.
3. Chỉ thiết kế live worker sau khi có idempotency NCC hoặc reconciliation `UNKNOWN_UPSTREAM`, cost snapshot, quy tắc refund NCC và tài khoản NCC staging thật.
4. Regression Hosting/VPS/Marketplace/Agency/affiliate và cơ chế ví dùng chung.
5. Không tạo ZIP cho đến khi 29/29 tính năng đã hoàn thiện và qua nghiệm thu theo yêu cầu chủ dự án.

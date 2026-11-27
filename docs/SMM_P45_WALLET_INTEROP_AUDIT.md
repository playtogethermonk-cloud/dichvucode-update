# P45.6 — Kiểm toán tĩnh sơ bộ tương tác ví VNHOST và SMM

**Chưa phải kiểm toán nghiệm thu tiền thật.** Phạm vi kiểm tra mã nguồn (không có kết nối DB production, NCC hay kiểm thử tranh chấp giữa tất cả worker). Mục tiêu xác định nơi sử dụng `User.money` và `User.reservedMoney` để không hiểu nhầm unit tests P45 đã chứng minh an toàn mọi dịch vụ.

| Nhóm ghi ví | Tệp chính | Quan sát từ mã | Chưa được kiểm chứng |
|---|---|---|---|
| Khấu trừ ví nền VNHOST | `src/services/balance.service.ts`, `src/services/log.service.ts` | Có điều kiện atomically kiểm tra `money - reservedMoney` khi trừ | Giao dịch đồng thời với tất cả worker P45 |
| Marketplace checkout | `src/features/marketplace/cart.ts` | Dùng `$expr` số dư khả dụng và transaction cùng đơn | Toàn bộ nhánh chuyển tiền/trả lại ví và log nối tiếp |
| Marketplace settlement/refund | `src/features/marketplace/finance.ts`, `post-settlement-recovery.ts` | Tồn tại cả khấu trừ reservation lẫn hoàn tiền cộng `money` | Toàn vẹn sổ `LogBalance`, idempotency và race SMM |
| Affiliate | `src/services/affiliate.service.ts` | Một nhánh rollback rút ví đã có `money - reservedMoney` | Các đường cộng tiền/hoàn tiền và tính toàn vẹn đa ví |
| Deposit/chargeback | `src/services/deposit.service.ts` | Đảo nạp tiền kiểm tra tiền khả dụng trước khi trừ | Giao dịch trạng thái hóa đơn + cập nhật ví khi retry |
| SMM checkout | `src/services/smm/live-checkout.service.ts` | `RESERVE` tăng `reservedMoney`, `CAPTURE` trừ cả `money`/`reservedMoney`, outbox/ledger có transaction | MongoDB real CI P45, NCC live, nhiều request cạnh tranh |
| SMM UNKNOWN/release/refund | `src/services/smm/live-review.service.ts`, `live-terminal-settlement.service.ts` | Hai-admin, transaction, kiểm tra ledger và log | Quy trình NCC cung cấp bằng chứng/chi phí, fault injection DB thực |

Việc thấy các điều kiện `$expr` **không đủ chứng minh** rằng mọi đường ghi ví an toàn. Cần tạo ma trận test đa dịch vụ trên replica set, kiểm tra `LogBalance` chung và sổ tiền, migration/unique index, các nhánh retry và failpoint. Mọi bản production phát hành trước khi vượt các cổng này phải được ghi là chưa nghiệm thu tài chính.

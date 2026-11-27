# Báo cáo triển khai P24 – Hợp đồng trả lời `add` NCC và kiểm thử smoke MongoDB staging

**Nguồn:** VNHOST SMM P23. **Phạm vi:** C05, C06, an toàn worker NCC. **Bản phát triển; không dùng production.**

## Mã đã thực hiện

| Tệp | Vai trò |
|---|---|
| `src/lib/smm/upstream-add-protocol.ts` | Chỉ `order` hợp lệ mới ACCEPTED; lỗi/timeout/malformed thành UNKNOWN; không auto retry |
| `src/services/smm/mock-add-qa.service.ts` | Chuyển kết quả **SYNTHETIC** vào transaction dispatch QA hiện có; không import HTTP NCC |
| `scripts/smm-p24-staging-smoke.ts` | Bài test **tự chọn chạy** qua MongoDB replica set staging: giữ tiền → chuẩn bị send-intent → kết quả tổng hợp → settle → kiểm toán |
| `tests/smm-p24-add-contract.test.mjs` | Sáu kiểm thử về dạng phản hồi NCC, không lộ lỗi thô, khóa gọi ngoài và smoke QA |
| `package.json` | Lệnh `npm run smm:smoke:staging` |

## Phân loại kết quả NCC

- JSON `{ "order": 12345 }` / `{ "order": "12345" }` hợp lệ, không có `error`: **ACCEPTED** (chỉ là quy tắc đọc dữ liệu; live dispatch vẫn khóa).
- Timeout, mất mạng, HTTP bất thường, JSON không hợp lệ, `{ "error": "..." }`, mã đơn rỗng/không hợp lệ: **UNKNOWN**, phải đối soát và **không gửi lại tự động**.
- `REJECTED_BEFORE_SEND` chỉ là nhánh giả lập QA chắc chắn **chưa** có request NCC. Không suy từ một lỗi API thực tế sang REJECTED.
- Adapter gốc `callSmmProvider` vẫn từ chối `add/cancel/refill` và cờ `SMM_CHECKOUT_ENABLED` giữ tắt.

## Chạy smoke trên môi trường staging (chưa được thực hiện trong lượt này)

Máy chạy cần có đầy đủ dependencies, một MongoDB **replica set staging cô lập**, index unique và fixture tài khoản, nhà cung cấp/dịch vụ giả lập. Tất cả giá trị kết nối giữ trong biến môi trường riêng, không commit. Lệnh dưới đây **có thay đổi tiền thử nghiệm**, không dùng người dùng/ví production:

```bash
export NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
export SMM_P24_E2E_ACK=STAGING_MUTATIONS_ARE_OK
# MONGODB_URI phải trỏ tới bản replica set staging riêng do người vận hành cung cấp
npm run smm:smoke:staging -- --execute USER_ID SERVICE_ID https://example.com/post/1 100 accepted
```

Kịch bản cuối: `accepted`, `accepted-partial`, `rejected`, `timeout`. `timeout` cố ý để lại khoản giữ QA ở `UNKNOWN_UPSTREAM` để kiểm chứng quy trình đối soát; không dọn sổ tự động. Lệnh thiếu `--execute`/ACK không mở MongoDB. Phải bảo đảm bộ unique index của QA và tài khoản staging có đủ số dư thử nghiệm.

## Kiểm thử và hạn chế

- SMM offline: **160/160 đạt**, trong đó **6/6** kiểm thử mới.
- Marketplace: **175/175 đạt**, static smoke đạt.
- Quét cú pháp: **1.115 file TS/TSX**, 0 parse error.
- Typecheck riêng module `upstream-add-protocol.ts`: đạt.
- Chưa chạy smoke MongoDB staging (không có kết nối) và chưa chạy NCC thật.
- `typecheck`/`next build` toàn hệ thống chưa xác nhận vì thiếu `node_modules` trong môi trường.

**Đếm theo chuẩn nghiệm thu:** 29/29 có mã nền một phần, 0/29 hoàn thành và nghiệm thu; 29/29 vẫn phải hoàn thiện/nghiệm thu. **Không bật production checkout hoặc gửi NCC.**

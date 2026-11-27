# P23 — Kiểm toán vòng đời ví và dispatch SMM trên staging

**Nguồn:** tiếp tục từ P22. Mọi thay đổi ở `worktree` và ZIP P23 là bản phát triển, không được dùng như release production.

## Hạng mục đã thay đổi

| Mã | File | Tác dụng | Trạng thái |
|---|---|---|---|
| C05 | `src/lib/smm/staging-ledger-audit.ts` | Đối chiếu RESERVE/CAPTURE/RELEASE/REFUND và sổ giữ tiền ở mọi trạng thái QA, kể cả đang gửi và không rõ | Đã có mã, chưa test DB |
| C06 | `src/lib/smm/staging-ledger-audit.ts` | Kiểm tra send-intent, cờ có gửi NCC hay không và quyết định hai quản trị viên | Đã có mã, chưa test DB |
| P0/C05/C06 | `scripts/smm-p23-staging-ledger-preflight.ts` | Kiểm toán chỉ đọc theo trang tối đa 100 đơn, snapshot MongoDB, tách staging/prod | Chưa chạy DB staging |
| P0 | `package.json`, `tests/smm-p23-ledger-lifecycle.test.mjs` | Lệnh kiểm toán riêng và 8 kiểm thử hồi quy mới | Kiểm thử đạt |

## Quy tắc đối soát quan trọng

- `RESERVED`: giữ tiền, chưa có attempt.
- `SUBMITTING`: giữ tiền, attempt `PREPARED` duy nhất, chưa gửi NCC thật trong QA.
- `UNKNOWN_UPSTREAM`: giữ tiền, attempt `UNKNOWN`, không tự gửi lại; có thể có đề xuất duyệt đang `PENDING`.
- `PROCESSING`/`COMPLETED`: đã CAPTURE; attempt nếu có phải `ACCEPTED`.
- `REJECTED`: đã RELEASE, attempt `REJECTED` và không có CAPTURE hoặc REFUND.
- `PARTIAL`: đã CAPTURE và REFUND một phần theo số tiền khớp sổ.
- `CANCELED`: hoặc RELEASE trước ghi nợ, hoặc CAPTURE và REFUND toàn bộ.
- Hồ sơ duyệt `APPROVED` phải cùng kết quả với attempt và trạng thái đơn; mọi mô phỏng QA không được có `supplierRequestSent=true`.

## Kết quả kiểm thử

- `npm run test:smm:offline`: **154/154 đạt**.
- `npm run test:marketplace`: **175/175 đạt**, static smoke đạt.
- `node scripts/marketplace-parse-check.cjs`: **1.112 file TS/TSX**, không có parse error.
- `tsc` riêng cho `src/lib/smm/staging-ledger-audit.ts`: đạt.
- **Không có MongoDB staging được kết nối**: không thể xác nhận transaction, snapshot hay chỉ số index khi chạy thật.
- Chưa xác nhận toàn dự án `typecheck`, `next build`, hoặc NCC staging.

## Điều kiện tiếp theo trước production

1. Chạy kiểm toán staging trên MongoDB replica set và làm sạch sai lệch theo quy trình 2 admin, có biên bản; không tự sửa DB bằng công cụ này.
2. Chạy kiểm thử tích hợp nhiều giao dịch đồng thời, mất mạng, duplicate request, Partial/Canceled, rollback và failover.
3. Triển khai worker NCC thật với tính duy nhất/idempotency được NCC xác nhận; tuyệt đối không tự retry UNKNOWN.
4. Kiểm thử end-to-end C05/C06/C07 và toàn bộ ngành khác, chạy `typecheck` và `build` trên máy có đầy đủ dependencies.

**Đếm chức năng:** 29/29 đã có mã một phần, 0/29 nghiệm thu đầy đủ, 29/29 còn phải hoàn thiện hoặc nghiệm thu. Giữ tất cả live checkout/dispatch/refund bị khóa.

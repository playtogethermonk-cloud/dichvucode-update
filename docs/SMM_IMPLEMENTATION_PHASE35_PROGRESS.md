# P35 – Kiểm chứng sổ tiền nguyên vẹn trước khi duyệt UNKNOWN hai Admin

**Nguồn:** P34 (`VNHOST_V454_SMM_P34_STALE_WORKER_RECOVERY_LATEST_SAFE_SOURCE.zip`), đối chiếu trực tiếp từng file nguồn. **Môi trường:** VNHOST V4.5.4 + SMM staging QA; không có lệnh gửi NCC hoặc mở checkout production.

## Thiếu sót được sửa

P34 đã chặn cách ly worker có chứng cứ tiền sai, nhưng bước duyệt `UNKNOWN_UPSTREAM` trong `unknown-review-qa.service.ts` chỉ tìm **một** `RESERVE` hợp lệ bằng `findOne`. Nếu cùng đơn có nhiều RESERVE, bản ghi bất thường hoặc bút toán sai chủ, quy trình duyệt có thể bỏ sót các dòng đó. Ở nhánh gọi lại kết quả `APPROVED`, hệ thống mới kiểm tra bút toán `CAPTURE/RELEASE` và trạng thái đơn, chưa đối chiếu toàn bộ sổ sau khi có hoàn tiền cũng như trạng thái khoản giữ ví.

## Mã mới và sửa đổi

1. `src/lib/smm/unknown-review-ledger-fence.ts`: hai hàm thuần `smmUnknownHeldLedgerIntact` và `smmUnknownApprovedLedgerIntact`. Từ chối nếu thiếu hoặc trùng RESERVE, sai `orderId`/`userId`/`businessKey`, trạng thái không `APPLIED`, tiền không nguyên dương an toàn, có bút toán lạ, sai trạng thái ví. Nhánh duyệt lặp xác minh đúng một CAPTURE hoặc RELEASE, hỗ trợ **một** bút toán REFUND thật hợp lệ cho PARTIAL/CANCELED QA.
2. `src/services/smm/unknown-review-qa.service.ts`: đọc toàn bộ sổ ví của đơn trong **cùng MongoDB snapshot transaction** với order/worker/ví; `.limit(4)` là cơ chế **fail closed** (mẫu có 4+ dòng không thể hợp lệ). Trước ghi quyết toán phải có đúng một RESERVE; khi xem lại kết quả đã duyệt phải khớp `review.attemptToken`, sổ tiền và trạng thái giữ tiền `consumed/released`. Không có đường ghi ngoài transaction, không tạo lệnh NCC.
3. `tests/smm-p35-unknown-review-ledger.test.mjs`: **10 ca kiểm thử mới** về trùng/thiếu/sai chủ RESERVE; bút toán bất thường; tiền ví; CAPTURE/RELEASE; hoàn tiền PARTIAL/CANCELED; kiểm tra tích hợp tĩnh và khóa route/checkout.

## Kết quả kiểm thử trong môi trường hiện tại

| Kiểm tra | Kết quả |
|---|---|
| `npm run test:smm:offline` | **265/265 đạt** (10 ca P35 mới) |
| `npm run test:marketplace` | **175/175 đạt**, static smoke đạt |
| `scripts/marketplace-parse-check.cjs` | **1.132 file TS/TSX**, 0 lỗi parse (không phải typecheck) |
| `tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck src/lib/smm/unknown-review-ledger-fence.ts` | **Đạt** |
| Full `npm run typecheck` | **Chưa đạt**, thiếu `node_modules` gồm `mongoose` và kiểu Node |
| MongoDB replica set staging, worker race, NCC sandbox | **Chưa chạy thực tế** |

## Bảo vệ và giới hạn

- QA chỉ cho staging cách ly; các cờ `SMM_CHECKOUT_ENABLED=false`, `SMM_UNKNOWN_REVIEW_QA_ENABLED=false` giữ nguyên mặc định.
- Đề xuất/duyệt vẫn yêu cầu 2 admin khác nhau và bằng chứng QA giả lập. Không bổ sung tRPC/HTTP/cron hoặc job tự quyết toán.
- Kiểm thử logic và kiểm tra cú pháp **không phải nghiệm thu transaction MongoDB thực tế**. Trước khi production: chạy trên replica set staging với đủ dependencies, thử hai admin duyệt đồng thời và transaction rollback; xác minh mongod unique index, ví VNHOST và NCC sandbox thật.

**Trạng thái sau P35:** 29/29 chức năng có mã một phần; 0/29 đã nghiệm thu đầy đủ; còn 29/29 cần hoàn thiện/nghiệm thu. Không coi P35 đã sẵn sàng production.

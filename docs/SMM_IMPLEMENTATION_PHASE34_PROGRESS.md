# VNHOST V4.5.4 + SMMPANEL2 – P34: Cách ly worker NCC QA treo, không gửi lại, không quyết toán nhầm

**Ngày:** 2026-11-22. **Nguồn:** ZIP P33 đã được đối chiếu trực tiếp 2.147 file; mọi file cũ ngoài 4 file sửa P34 đều giữ nguyên byte. **Phạm vi:** C05/C06 – worker giả lập staging QA, không có HTTP NCC hay checkout production.

## Thiếu sót đã xử lý

Trước P34, `qaQuarantineStaleSmmWorkerClaim` đã có transaction và điều kiện worker treo 10 phút, nhưng chỉ kiểm tra có bản ghi giữ tiền (`RESERVE`) và khoản giữ của người dùng. Nó chưa từ chối một khoản giữ bị **trùng, sai chủ, sai khóa nghiệp vụ**, hoặc **CAPTURE/RELEASE/REFUND đã tồn tại trước khi cách ly**. Trong trường hợp dữ liệu lỗi như vậy, cách ly thành `UNKNOWN_UPSTREAM` có thể che khuất sai lệch tài chính.

## Thay đổi mã thực tế

1. `src/lib/smm/worker-recovery-evidence.ts`: quy tắc thuần để xác định `NOT_ACTIVE_CLAIM`, `INVALID_CLAIM_TIME`, `NOT_STALE`, `EVIDENCE_MISMATCH` hoặc `READY_TO_QUARANTINE`. Dùng lại fence quyết toán P33, bắt buộc đủ 10 phút, đúng chủ đơn/chủ ví/NCC, UUID intent/claim, thời điểm, một RESERVE và không có bút toán kết quả.
2. `src/services/smm/dispatch-worker-qa.service.ts`: kiểm tra toàn bộ journal (giới hạn 9 dòng, kể cả loại không hợp lệ), khóa nghiệp vụ, ví còn giữ tiền, worker claim và chứng cứ tiền **bên trong cùng MongoDB snapshot transaction**. Chỉ sau khi đạt `READY_TO_QUARANTINE` mới được CAS theo `orderId + claimToken + workerClaimedAt + phase + dấu chưa hoàn tất`; đổi sang `UNKNOWN_UPSTREAM` + `REVIEW_REQUIRED`. Không tạo bút toán, không hoàn tiền, không gửi hoặc retry NCC.
3. `scripts/smm-p34-stale-worker-recovery.ts`: công cụ CLI staging riêng: `--inspect` liệt kê tối đa 50 worker claim mỗi trang, gom mã lỗi và tối đa 10 orderId mẫu; `--quarantine ORDER_ID` chỉ cho phép **một đơn chỉ định**, xác nhận thủ công bằng flag riêng rồi gọi transaction an toàn. Không mở tRPC/HTTP/cron.
4. `package.json`, `.env.example`: lệnh `smm:worker:recovery:staging`, cờ xác nhận **mặc định tắt**; biến audit limit/cursor.
5. `tests/smm-p34-worker-recovery.test.mjs`: 12 ca mới. Cập nhật một regex kiểm thử P27 để kiểm tra CAS nhiều trường khi cú pháp xuống dòng thay đổi.

## Lệnh vận hành (CHỈ database staging tách biệt)

Phải có `NODE_ENV=development`, `SMM_MODE=mock`, `SMM_CHECKOUT_ENABLED=false`, `SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT`, `SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT`, `SMM_FINANCE_STAGING_DB_NAME=<tên DB staging>` đúng MongoDB replica set đang kết nối và `MONGODB_URI` dành riêng cho QA. **Không dùng database VNHOST production.**

- Chỉ đọc: thiết lập `SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY`, chạy `npm run smm:worker:recovery:staging -- --inspect`. Tùy chọn phân trang `SMM_P34_WORKER_AUDIT_LIMIT=25` (1–50), `SMM_P34_WORKER_AFTER_ID=<ObjectId>`.
- Cách ly thủ công một đơn: ngoài các cờ QA trên, bắt buộc `SMM_DISPATCH_WORKER_QA_ENABLED=STAGING_ONLY_I_ACCEPT`, `SMM_P27_WORKER_ACK=STAGING_P27_WRITES_ARE_OK`, `SMM_P34_MANUAL_QUARANTINE_ACK=STAGING_P34_ONE_ORDER_OK`; chạy `npm run smm:worker:recovery:staging -- --quarantine <ORDER_ID>`. Bất kỳ bằng chứng tiền/worker nào không khớp đều bị từ chối; **không tự sửa**.
- Tất cả cờ trên phải do người vận hành staging thiết lập có chủ đích; mặc định `.env.example` là `false`. Không có lệnh gọi NCC hay tự khởi động scheduler. Kết quả `UNKNOWN` chỉ có thể giải quyết qua quy trình duyệt hai admin QA.

## Kiểm thử đã chạy

| Hạng mục | Kết quả |
|---|---|
| `npm run test:smm:offline` | **255/255 đạt**, gồm 12 ca P34 mới |
| `npm run test:marketplace` | **175/175 đạt**, static smoke đạt, cú pháp **1.131 file TS/TSX**, 0 lỗi parse |
| `tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck src/lib/smm/worker-recovery-evidence.ts` | **Đạt** |
| Áp dụng bản vá P33→P34 trên nguồn ZIP P33 sạch | Kiểm tra riêng; xem manifest/bản vá P34 |
| Staging MongoDB replica set thực tế | **Chưa chạy**; không có staging/`node_modules` phù hợp trong môi trường này |
| Build/typecheck toàn dự án | **Chưa đạt/chưa thể xác nhận**, thiếu dependencies |
| NCC sandbox/production checkout | **Không chạy**, vẫn khóa |

## Điều kiện còn thiếu trước nghiệm thu

Cài dependencies sạch (`npm ci`), chạy typecheck/build trên staging, kiểm tra index/transaction/replica set; chạy hai lệnh P34 thực tế với mẫu worker treo và mẫu bút toán lỗi; thử concurrent CAS với worker đang hoàn tất, xác minh rollback và phê duyệt hai admin; tích hợp NCC sandbox riêng. Không coi kiểm thử logic/tĩnh là nghiệm thu production.

**Trạng thái:** **29/29 có mã một phần**, **0/29 nghiệm thu đầy đủ**, **29/29 còn cần hoàn thiện/nghiệm thu**. Chức năng NCC thật và giao dịch tiền thật chưa mở.

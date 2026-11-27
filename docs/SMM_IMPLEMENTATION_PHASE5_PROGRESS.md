# VNHOST V4.5.4 + SMMPANEL2 — Phase 5: Batch reservation trong database thử nghiệm

**Đường dẫn source đang làm việc:** `/mnt/data/vnhost_smm_implementation/worktree/`.
**Phạm vi người dùng đã chọn:** 29 chức năng C01–C10, A01–A12, X02–X08, không bao gồm X01.
**Trạng thái:** ĐANG TRIỂN KHAI, KHÔNG PHẢI 100%/29. KHÔNG TẠO ZIP/DEPLOY, KHÔNG GỌI NCC GHI ĐƠN THẬT.

## 1. Công việc làm thực tế trong lượt này

### A01/A02/A03 — Batch chạy thử, vẫn chưa được bật trên production

- `src/models/smm-batch.model.ts`: tạo model batch `smm_batches`, `userId + clientIdempotencyKey` có unique index; trạng thái RESERVED/CANCELED.
- `src/models/smm-order.model.ts`: thêm `batchId`, `batchChildIndex`, `scheduledAt` cho SMM order, unique partial `(batchId, batchChildIndex)` để đơn lẻ không bị ảnh hưởng.
- `src/models/smm-job.model.ts`: thêm `HELD`, `CANCELED`, cho phép ghi job DISPATCH đúng `dueAt` nhưng KHÔNG được worker gửi.
- `src/lib/smm/batch-checkout-rules.ts`: fingerprint bao gồm toàn bộ nội dung plan đã chuẩn hóa, child key riêng từng đơn, cộng giá bằng BigInt và từ chối tổng vượt giới hạn an toàn.
- `src/services/smm/batch-checkout.service.ts`:
  - `createSmmTestBatch`: yêu cầu mock + non-production + DB `smm_*_test` + `SMM_TEST_CHECKOUT_ACK` + `SMM_TEST_BATCH_ENABLED=true`.
  - Trong **một** `session.withTransaction`: lấy catalog/pricing, kiểm tra min/max của từng lần, tổng tiền >0, tạo batch, giữ **tổng tiền** một lần bằng cập nhật có điều kiện trên User, tạo tối đa 200 SmmOrder, 200 ledger RESERVE và 200 `SmmJob` status `HELD` theo lịch.
  - **Không** gọi NCC `add` và không thay đổi `User.money`; chỉ tăng `User.reservedMoney` trong DB test.
  - `cancelSmmTestBatch`: hủy toàn bộ khi mọi đơn vẫn RESERVED, job vẫn HELD và ledger khớp; đổi trạng thái job/đơn + giải phóng tổng reserved + tạo ledger RELEASE trong **cùng transaction**; gọi lặp sau CANCELED không giải phóng lần hai.
  - Danh sách batch của khách luôn lọc `userId`; admin được xem tổng hợp không cần secret NCC.
- `src/trpc/routers/smm.router.ts`: ba thủ tục `testBatches`, `createTestBatch`, `cancelTestBatch` qua `protectedProcedure` + rate limit; `info.checkoutEnabled` vẫn `false`.
- `src/trpc/routers/admin-smm.router.ts`: `testBatches` chỉ đọc qua `adminProcedure`.
- `/smm/plan`: xem kế hoạch trước, tạo/cancel batch THỬ khi có cờ; khi chưa có cờ không hiện nút thử. Nút mua thật tiếp tục disabled.
- `/adminPanel/smm`: xem batch thử, trạng thái và lịch; nút mô phỏng capture đơn lẻ không xuất hiện với đơn batch.
- `src/services/smm/checkout.service.ts` + `settlement.service.ts`: chặn cancel/capture/terminal trên từng child batch để không phá vỡ tổng ledger.
- `src/services/smm/pricing.service.ts`: sửa lỗi đọc MongoDB session song song bằng cách thực hiện tuần tự trong transaction.
- `scripts/smm-db-preflight.ts`: kiểm tra unique index `smm_batches(userId,clientIdempotencyKey)` và `smm_orders(batchId,batchChildIndex)` là partial, bên cạnh các index có sẵn.
- `.env.example`: thêm `SMM_TEST_BATCH_ENABLED=false` mặc định.

## 2. Kiểm thử đã chạy trong môi trường hiện tại

| Kiểm tra | Kết quả | Phạm vi |
|---|---|---|
| `npm run test:smm` | **44/44 PASS** | 5 unit/static test mới cho fingerprint, tổng tiền, child key, schedule, cờ kiểm soát + 39 test trước |
| `npm run test:marketplace` | **175/175 PASS** | Unit, smoke và scan cú pháp toàn repository, **không** có DB |
| TypeScript syntax parser trên các file thay đổi | **PASS** | Chỉ parse/cú pháp |
| `npm run typecheck` | **CHƯA PASS** | Thiếu `node_modules` và `@types/node`, `mongoose`... trên môi trường thực hiện |
| `next build` | **CHƯA CHẠY** | Không có dependencies đầy đủ |
| MongoDB transaction & concurrency test | **CHƯA CHẠY** | Không có staging replica set và dữ liệu/khóa test |
| Provider `add`, live cancellation/refill, live cron dispatch | **CHƯA TRIỂN KHAI** | Vẫn bị khóa |

**Không diễn giải các test tĩnh là bằng chứng giao dịch MongoDB thực tế an toàn.**

## 3. Điều kiện kiểm thử staging trước khi mở bất kỳ worker nào

1. Tạo MongoDB replica-set **dành riêng cho QA**, database có dạng `smm_<tên>_test`. Không chép DB production và không chép secret từ hai ZIP.
2. Môi trường riêng: `NODE_ENV=test` hoặc `development`; `SMM_MODE=mock`, `SMM_TEST_CHECKOUT_ACK=I_ACCEPT_TEST_WALLET_MUTATIONS`, `SMM_TEST_BATCH_ENABLED=true`. Mặc định trong `.env.example` vẫn tắt.
3. Cài dependencies theo `package-lock.json`; tạo đầy đủ các index trên DB test và chạy `npm run db:preflight:smm`.
4. Với user ví giả, tạo batch gồm nhiều link/lần, kiểm tra: `User.money` không đổi; `reservedMoney` tăng đúng tổng; số record order/ledger/job bằng `childCount`; mọi job `HELD`.
5. Gọi lại cùng idempotency key cùng payload, xác nhận trả đúng 1 batch, không tăng tiền; thay payload cùng key phải trả CONFLICT. Kiểm thử hai request đồng thời.
6. Hủy batch một lần/hai lần đồng thời, so sánh tiền giữ, ledger RELEASE, trạng thái đơn và job. Cố tình fail một write giữa transaction để xác nhận toàn bộ rollback.
7. Không chạy `add` NCC và không đổi job `HELD` thành `PENDING` cho đến khi thiết kế dispatcher/reconciliation live đủ điều kiện.
8. Chạy `npm run typecheck`, `npm run build` và regression Hosting/VPS/Marketplace trên staging trước khi merge/deploy.

## 4. Phần chưa hoàn thành của 29 chức năng

- A01/A02/A03 mới có **xem trước + lưu, giữ và hủy batch trong test DB**, CHƯA có scheduler thật, dripfeed/dispatch live, lifecycle child sau dispatch, hoàn tiền từng child, và cancellation chính sách chuẩn.
- C05/C06/C07 cần thử MongoDB transactions, reconciliation NCC, external cancellation/refill, automatic refund dựa trên bằng chứng.
- C09 mới có API SMMv2 read-only; vẫn thiếu write actions, compatibility numeric alias, full audit/tenant scope.
- A04, A06–A12, X02–X08 còn thiếu các phần đã liệt kê trong ma trận yêu cầu, không được coi là hoàn thiện chỉ vì có route hoặc UI sơ bộ.
- **Không có bản ZIP mới**; chỉ cập nhật `worktree`.

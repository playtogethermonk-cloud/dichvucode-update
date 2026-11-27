# VNHOST V4.5.4 + SMMPANEL2 — Báo cáo triển khai P13

**Ngày đối chiếu:** 2026-11-22  
**Phạm vi đã duyệt:** C01–C10, A01–A12, X02–X08 (29 mục); không triển khai X01.  
**Trạng thái:** Đã triển khai thêm scheduler **chỉ đọc trạng thái NCC**, chưa nghiệm thu tích hợp hoặc toàn bộ 29 chức năng.  
**Thư mục code:** `/mnt/data/vnhost_smm_implementation/worktree/` — không tạo ZIP, không tác động production.

## 1. Mã nguồn thật được bổ sung ở P13

- `src/lib/smm/status-scheduler.ts`: xác nhận bốn công tắc an toàn, kiểm tra Bearer secret bằng hash và so sánh constant-time, tính lịch đọc tiếp theo, thời gian retry exponential có giới hạn, dừng khi cần đối soát.
- `src/services/smm/status-scheduler.service.ts`: chọn tối đa 5 đơn thực có mã NCC, loại đơn QA, chạy tuần tự, không thực hiện `add/cancel/refill` hoặc cập nhật ví. Lỗi cạnh tranh lease (`CONFLICT`) được bỏ qua, không ghi nhận là lỗi NCC và không ghi đè lịch worker khác. Khi đọc thất bại, chỉ lưu số lần thất bại và thời điểm thử lại, không lưu thông điệp lỗi/secret NCC.
- `src/app/api/internal/smm/poll-status/route.ts`: endpoint GET riêng cho scheduler ngoài; header `Authorization: Bearer <secret>`, secret 32–512 ký tự, không chấp nhận token qua URL. Phản hồi `Cache-Control: no-store`, không trả lỗi NCC/DB thô.
- `src/models/smm-order.model.ts`: `nextProviderPollAt`, `pollFailureCount`, `pollPausedForReview`, index tổ hợp cho danh sách đến hạn.
- `src/services/smm/reconciliation.service.ts`: đọc trạng thái cập nhật lịch, tự tạm dừng khi NCC trả trạng thái kết thúc/không rõ/mâu thuẫn; nếu đã bị tạm dừng, một lần admin đọc lại không thể tự bật lại polling.
- `src/app/adminPanel/smm/reconciliation/page.tsx` và `admin-smm.router.ts`: hiển thị trạng thái scheduler, ngày poll kế tiếp, lỗi và lý do tạm dừng.
- `scripts/smm-observation-preflight.ts`: kiểm tra **chỉ đọc** index scheduler trên database staging.
- `.env.example`: bổ sung `SMM_STATUS_SCHEDULER_ENABLED=false`, `SMM_STATUS_SCHEDULER_SECRET=` không có giá trị thực.
- `tests/smm-status-scheduler.test.mjs`: kiểm thử công tắc, Bearer token, lịch, retry, giới hạn batch, giới hạn chỉ đọc.

## 2. Hàng rào an toàn

Endpoint chỉ khả dụng khi **đồng thời**:

```dotenv
SMM_MODE=live
SMM_STATUS_RECONCILIATION_ENABLED=true
SMM_CHECKOUT_ENABLED=false
SMM_STATUS_SCHEDULER_ENABLED=true
SMM_STATUS_SCHEDULER_SECRET=<secret ngẫu nhiên tối thiểu 32 ký tự>
SMM_PROVIDER_HOST_ALLOWLIST=<hostname HTTPS đã duyệt>
```

Các giá trị trên là **hướng dẫn**, không phải cấu hình đã kích hoạt. Không đặt secret vào mã, tài liệu, URL hoặc log. Không thêm `vercel.json`/cron schedule: tác vụ không tự chạy sau khi triển khai code.

**Phân biệt rõ:** `live` ở adapter có thể gọi nhà cung cấp thật. Chỉ sử dụng cấu hình trên với NCC staging/test được phê duyệt, database staging riêng và các cổng giao dịch tài chính bị tắt. Worker không tự hoàn tiền, không tự thay trạng thái canonical, không cho phép chạy các tác vụ ghi NCC.

Khi cần đối soát tài chính, `pollPausedForReview=true` giữ đơn ngoài lịch tự động. Chưa có quy trình quản trị phê duyệt mở lại; đây là chủ ý an toàn, không phải chức năng đã hoàn tất.

## 3. Kiểm thử đã chạy trong lượt này

| Kiểm tra | Kết quả | Giới hạn |
|---|---:|---|
| `node --experimental-strip-types --test tests/smm-*.test.mjs` | **61/61 PASS** | Unit và kiểm tra tĩnh; không DB/NCC thật |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** | Hồi quy hiện có |
| `node scripts/marketplace-static-smoke.cjs` | **PASS** | Kiểm tra cấu trúc liên kết |
| `node scripts/marketplace-parse-check.cjs` | **1.044 file, 0 parse errors** | Không phải TypeScript typecheck |
| Patch P13 delta áp dụng thử lên P12 | **PASS** | Không thực thi ứng dụng |
| Patch P13 tích lũy áp dụng lại lên P1 | **PASS: 62/62 file khớp byte** | Không phải build/runtime test |

Không có `node_modules` trong `worktree`: **chưa chạy** `npm run typecheck`, `npm run build` hoặc test end-to-end. Chưa có database MongoDB staging replica set, NCC staging và queue/cron thực sự; do đó **chưa nghiệm thu C06/C08 hay worker production**.

## 4. Kiểm thử staging cần làm trước khi bật scheduler

1. Cài dependencies theo lockfile, chạy typecheck/build.
2. Kết nối DB staging replica set, đảm bảo không dùng dữ liệu tiền thật.
3. Kiểm tra unique index `(orderId,observationHash)` và index scheduler `(qaSandbox,pollPausedForReview,nextProviderPollAt)` bằng preflight chỉ đọc. Việc tạo index nếu thiếu phải review riêng.
4. Dùng NCC staging HTTPS, xác nhận IP/hostname allowlist, TLS, giới hạn timeout và lỗi đọc trạng thái.
5. Chạy mô phỏng 2 scheduler đồng thời: chỉ một request NCC trên mỗi lease, lần xung đột không ghi đè lịch.
6. Kiểm tra theo dõi 5 đơn/lượt, retry/backoff, review hold sau Completed/Partial/Canceled/Failed/Unknown.
7. Chạy đối soát tiền: đảm bảo `User.money`, `reservedMoney`, `LogBalance`, `SmmWalletOperation`, `SmmOrder.status` không thay đổi trong lượt đọc.
8. Chỉ sau phê duyệt mới tạo lịch gọi endpoint định kỳ; tránh bật flag mà thiếu giám sát.

## 5. Trạng thái 29 mục — chỉ tính file hiện có, không dựa báo cáo cũ

- **Đã có một phần mã:** C01–C04 (NCC/catalog/pricing/báo giá), C05 (QA giao dịch), C06 (đọc trạng thái, scheduler chỉ đọc), C07 (yêu cầu nội bộ), C08 (admin), C09 (API chỉ đọc), A01–A03 (xem trước lịch/bulk), A05 (giá cấp), A08 (Coupon xem trước), X02 (tỷ giá hiển thị).
- **Chưa hoàn tất/không nghiệm thu:** thanh toán và dispatch thật, đối soát hoàn tiền production, `cancel/refill` NCC, API ghi, thực thi lịch và batch, báo cáo lợi nhuận chuẩn kế toán, affiliate khớp sổ.
- **Còn thiếu mã hoặc thiếu bằng chứng triển khai đủ:** A04, A06, A07, A09–A12, X03–X08 cùng các phần còn thiếu của C10 và A08.

**Không tuyên bố hoàn thành 29/29.** Tiếp theo ưu tiên kiểm thử MongoDB replica set và hợp đồng dispatch NCC an toàn với xử lý trạng thái không rõ, trước khi mở giao dịch tiền thật.

## 6. Bảo toàn mã nguồn, không ZIP

- `docs/SMM_PHASE13_DELTA_SOURCE_CHANGES.patch`: chỉ thay đổi **P12 → P13**, 10 đường dẫn mã/tests/cấu hình.
- `docs/SMM_PHASE13_CUMULATIVE_SOURCE_CHANGES.patch`: bản vá văn bản **P1 → P13**, đã kiểm tra replay 62/62 file.
- Không áp dụng tuần tự P12 và P13 tích lũy; bản tích lũy đã bao gồm mọi thay đổi trước đó kể từ P1.
- Hai bản ZIP nguồn gốc và bản P1 không bị sửa. Không tạo bất cứ ZIP mới nào trong P13.

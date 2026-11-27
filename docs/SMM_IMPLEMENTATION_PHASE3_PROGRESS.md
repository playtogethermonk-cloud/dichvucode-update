# VNHOST + SMMPANEL2: Báo cáo tiến độ phần quan sát NCC và yêu cầu hậu mãi

**Thư mục làm việc:** `/mnt/data/vnhost_smm_implementation/worktree`.

**Trạng thái:** ĐANG TRIỂN KHAI (chưa hoàn thành 29 chức năng). KHÔNG tạo ZIP, KHÔNG deploy, KHÔNG chỉnh sửa bản ZIP gốc.

## Đã thêm code thực tế trong lượt này

- `src/lib/smm/provider-status.ts`: chuẩn hóa phản hồi `status` SMMv2; kiểm tra số lượng, chi phí, tiền tệ; trạng thái terminal chỉ tạo tín hiệu cần đối soát, không tự quyết toán.
- `src/models/smm-provider-observation.model.ts`: nhật ký quan sát NCC, chống ghi trùng theo fingerprint/order.
- `src/services/smm/provider-observation.service.ts`: quản trị viên chủ động kiểm tra **từng đơn** hoặc **tối đa 5 đơn/lượt**, có lease 60 giây, khoảng cách poll tối thiểu 60 giây, chỉ HTTP read action `status`, có khóa `SMM_STATUS_OBSERVATION_ENABLED` mặc định OFF. Ghi sự kiện và cập nhật trường quan sát riêng, KHÔNG đổi `SmmOrder.status`, KHÔNG trừ/hoàn tiền và KHÔNG gọi `add/cancel/refill`.
- `src/app/api/internal/smm/status-poll/route.ts`: endpoint POST chỉ dành cho scheduler đã xác thực bởi `SMM_STATUS_WORKER_TOKEN` ≥32 ký tự. Mỗi lần tối đa 2 poll tuần tự; **chưa đăng ký lịch chạy tự động** và vẫn cần các cờ đọc trạng thái bật riêng.
- `src/models/smm-aftercare-request.model.ts`: yêu cầu CANCEL/REFILL **chỉ tại VNHOST**, unique theo `(orderId, kind)`; chưa tạo lệnh NCC.
- `src/services/smm/aftercare.service.ts`: chủ đơn tạo yêu cầu theo loại và điều kiện, kiểm tra dịch vụ/NCC có quyền hủy/refill; idempotent; cần `SMM_AFTERCARE_REQUESTS_ENABLED=true` cùng `SMM_MODE=live`.
- `src/models/smm-order.model.ts`: bổ sung `lastObservedStatus`, `lastObservedAt`, `needsFinancialReview` và poll lease/token; giữ nguyên trạng thái tài chính.
- `src/services/smm/checkout.service.ts`: đưa trường quan sát vào serializer đơn, không mở checkout thật.
- `src/trpc/routers/smm.router.ts` và `src/trpc/routers/admin-smm.router.ts`: thêm API có xác thực và rate limit, không sử dụng quyền không xác thực; vẫn giữ nguyên route hiện hữu.
- `src/app/smm/page.tsx`, `src/app/adminPanel/smm/page.tsx`: giao diện xem quan sát, lịch sử, poll thủ công và yêu cầu hậu mãi (nhãn rõ 'chưa gửi NCC').
- `scripts/smm-db-preflight.ts`: bổ sung kiểm tra 2 unique indexes mới cho DB thử nghiệm.
- `tests/smm-provider-status.test.mjs`, `tests/smm-observation-static.test.mjs`: kiểm tra từ vựng status, phản hồi hỏng, phân loại review, điều kiện hậu mãi và ranh giới không tác động tiền.

## Trạng thái theo mã mục tiêu

| Mã | Trạng thái đến thời điểm này |
|---|---|
| C06 | **Một phần**: đã có parser, poll thủ công/batch read-only, history + flag review. CHƯA có worker chạy lịch tự động, đối soát thực tế, hoàn tiền NCC tự động an toàn. |
| C07 | **Một phần**: đã lưu request hủy/refill nội bộ từ chủ đơn. CHƯA gửi cancel/refill thật, chưa poll refill_status. |
| C08 | **Một phần**: admin xem trạng thái NCC và danh sách yêu cầu hậu mãi. Chưa có workflow quyết toán/duyệt đầy đủ. |
| C01/C02/C03/C04/C05/C10/A05/A08 | Giữ nguyên tiến độ P0–P2, chưa hoàn thành. |
| C09, A01–A04, A06–A07, A09–A12, X02–X08 | Chưa nghiệm thu; nhiều mục chưa có mã trong worktree. |
| X01 | Không thuộc phạm vi đã chọn. |

## Cấu hình an toàn

```dotenv
SMM_MODE=disabled
SMM_STATUS_OBSERVATION_ENABLED=false
SMM_AFTERCARE_REQUESTS_ENABLED=false
# Only configure a strong worker token in a secret manager, not in version control.
# SMM_STATUS_WORKER_TOKEN=<at-least-32-random-characters>
```

Khi chạy test có NCC hợp lệ, việc bật đọc trạng thái cần **cả** `SMM_MODE=live` và `SMM_STATUS_OBSERVATION_ENABLED=true`; yêu cầu hậu mãi chỉ được lưu khi bật cờ sau tương ứng, hoàn toàn **không** gọi NCC để hủy/refill. Không bật trên production trước khi đối chiếu và kiểm thử quyền/tenant, API key và chỉ số tiền.

## Kết quả kiểm tra

- `npm run test:smm`: **28/28 PASS** (logic thuần và kiểm tra cấu trúc). Không có test kết nối MongoDB, không có test NCC thực.
- TypeScript transpile syntax: **13/13 file TypeScript/TSX được kiểm tra PASS** (phân tích cú pháp, **không phải** `tsc --noEmit`).
- Chưa thể chạy `npm run typecheck` hoặc `npm run build` vì thư mục không có `node_modules` và chưa có môi trường dependencies được cài.
- Chưa chạy DB preflight vì chưa có MongoDB staging replica set. Đừng suy diễn rằng dữ liệu/transaction/index đã được xác minh.

## Chưa đủ điều kiện hoàn thành 100%

Cần bổ sung migration và kiểm thử indexes, wallet atomic/idempotency với replica set, adapter write an toàn có reconciliation, đơn batch/dripfeed/schedule, API đại lý token scopes, Child Panel tenancy, i18n, RBAC, security/session, hỗ trợ khách và toàn bộ regression test. Cấu trúc quan sát NCC chỉ là một bước đệm, không được tính là xong C06/C07.

**Nguyên tắc bàn giao:** Không tạo ZIP mới cho đến khi 29/29 mục đủ code và nghiệm thu chạy thật, gồm typecheck, build, security, MongoDB transactions và test hồi quy.

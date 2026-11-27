# VNHOST V4.5.4 + SMMPANEL2 — Tiến độ triển khai P14

**Mốc:** 2026-11-22  
**Phạm vi đã chốt:** 29 mục C01–C10, A01–A12, X02–X08; X01 không nằm trong phạm vi.  
**Trạng thái:** Tiếp tục C05/C06 dưới dạng **QA staging cô lập**; **chưa đạt 29/29**, chưa nghiệm thu MongoDB/NCC thật, không triển khai production và **không tạo ZIP**.

## 1. Đã kiểm chứng mã nguồn đầu vào

- Đầu lượt làm việc, thư mục `worktree` chỉ còn tài liệu; mã ứng dụng được khôi phục từ `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip` (1.851 file) và áp dụng `docs/SMM_PHASE13_CUMULATIVE_SOURCE_CHANGES.patch` (62 đường dẫn nguồn).
- Đã chạy `git apply --check` trước khi áp dụng. Không chỉnh sửa nguồn ZIP; không sao chép `.env` thật.
- Bản vá P14 tích lũy có thể áp dụng **trực tiếp trên P1 sạch**, không cần áp dụng thêm P13; bản P14 delta chỉ áp dụng trên P13.

## 2. Mã thực sự bổ sung ở P14

1. `src/models/smm-dispatch-attempt.model.ts`: sổ **một send-intent/đơn** có unique index `orderId` và `attemptToken`; không thể mặc định tái gửi đơn đã mất kết nối.
2. `src/lib/smm/dispatch-qa.ts`: bộ kiểm tra chế độ QA, điều kiện đơn đủ tiền giữ, kết quả ACCEPTED/REJECTED/UNKNOWN và chống chuyển trạng thái mâu thuẫn.
3. `src/services/smm/dispatch-qa.service.ts`: hai thao tác **không công khai**:
   - `qaPrepareSmmDispatch`: sau khi xác minh khoản giữ, ghi send-intent và chuyển `RESERVED → SUBMITTING` **trong một giao dịch MongoDB**. Gọi lại cùng đơn trả đúng send-intent, không tạo mới.
   - `qaSimulateSmmDispatchResult`: **chỉ mô phỏng**, không gọi API NCC. ACCEPTED ghi nợ ví (CAPTURE) và đặt `PROCESSING`; REJECTED giải phóng khoản giữ và đặt `REJECTED`; UNKNOWN giữ nguyên khoản giữ và đặt `UNKNOWN_UPSTREAM` để đợi người xử lý. Trạng thái đơn, lịch sử tiền và sổ gửi được ghi cùng transaction; có unique business key cho bản ghi ví.
4. `src/services/smm/staging-finance.service.ts`: cho phép dùng lại preflight QA staging/replica/index từ service giữ tiền đã có, không thay luồng public.
5. `scripts/smm-dispatch-qa-preflight.ts`: kiểm tra **chỉ đọc** replica set và unique index của `smm_orders`, `smm_wallet_operations`, `smm_dispatch_attempts`; không tạo index hoặc sửa dữ liệu.
6. `.env.example`: thêm `SMM_DISPATCH_QA_ENABLED=false` mặc định, không chứa khóa hoặc cấu hình thật.
7. `tests/smm-dispatch-qa.test.mjs`: 7 kiểm thử mới cho khóa QA, nghiệp vụ chuyển trạng thái, chống gửi lặp và xác nhận không có đường public API gọi service QA.

**Chú ý:** QA gửi đơn là một bước trung gian để thiết kế bền vững; hiện không có NCC `add` request, không có worker ghi NCC, không có endpoint mua, không có job cron mới. Mọi tác vụ NCC ghi vẫn bị chặn trong `provider-client.ts`.

## 3. Rào chắn an toàn

Tất cả điều kiện dưới đây phải đồng thời đúng **trên một MongoDB staging replica set tách biệt** mới cho phép gọi service QA từ công cụ kiểm thử nội bộ:

```dotenv
NODE_ENV=development
SMM_MODE=mock
SMM_CHECKOUT_ENABLED=false
SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT
```

Các giá trị là **ví dụ triển khai staging**, không được coi là đã kích hoạt. Chương trình đối chiếu cả tên database thực đang kết nối, bắt buộc replica set và unique index tồn tại trước khi viết; không cho chạy trong production.

**Lý do giữ trạng thái UNKNOWN:** API SMMv2 thường không cam kết idempotency cho `add`. Một client timeout sau khi nhà cung cấp đã nhận đơn không thể biết chắc đơn đã tạo hay chưa. Chỉ có sổ gửi cục bộ **không đủ chứng minh exactly-once giữa hai hệ thống**; vì vậy tuyệt đối không tự gửi lại lệnh `add` khi kết quả mơ hồ, mà cần bằng chứng từ NCC/đối soát thủ công.

## 4. Kết quả kiểm thử thực hiện trong lượt này

| Lệnh/đối chiếu | Kết quả | Phạm vi |
|---|---:|---|
| `node --experimental-strip-types --test tests/smm-*.test.mjs` | **68/68 PASS** | Logic và kiểm tra tĩnh, không phải DB/NCC integration |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** | Hồi quy Marketplace hiện có |
| `node scripts/marketplace-static-smoke.cjs` | **PASS** | Cấu trúc liên kết/router Marketplace |
| `node scripts/marketplace-parse-check.cjs` | **1.048 file TS/TSX, 0 parse errors** | Chỉ phân tích cú pháp, không typecheck |
| `tsc --noEmit ... src/lib/smm/dispatch-qa.ts` | **PASS** | Kiểm tra TypeScript module thuần |
| `npm run typecheck` | **Không đạt do dependencies chưa cài** | `Cannot find module 'mongoose'`, thiếu `@types/node` và nhiều dependency khác; không kết luận code type-safe |
| Patch P13→P14 trên P13 sạch | **PASS** | 67/67 đường dẫn nguồn khớp byte |
| Patch P1→P14 trên P1 sạch | **PASS** | 67/67 đường dẫn nguồn khớp byte |

**Chưa thực hiện** `npm ci` (registry/dependency chưa sẵn), `npm run build`, kiểm thử MongoDB replica set, mô phỏng hai worker đồng thời với DB thật, kiểm thử NCC staging hoặc phát hành production.

## 5. Việc cần làm tiếp

1. Cài dependencies trên máy staging có registry, kiểm tra TypeScript/build và xử lý lỗi phát hiện được.
2. Chuẩn bị MongoDB replica set với **dữ liệu giả**, tạo và kiểm chứng unique index (tác vụ tạo index phải phê duyệt riêng). Chạy preflight chỉ đọc.
3. Thử đồng thời 2 yêu cầu prepare và 2 lần record outcome trên DB thật: chỉ một send-intent, một CAPTURE/RELEASE; mô phỏng lỗi transaction giữa chừng không được đổi số dư.
4. Kiểm thử kết quả UNKNOWN và đối soát; chỉ sau khi xây dựng bằng chứng NCC mới có thể bổ sung bước dispatch thật. Không tự retry `add` khi nhà cung cấp không có cơ chế idempotency.
5. Sau khi C05–C07 và C09 đủ điều kiện nghiệm thu, tiếp tục những module đã chốt còn thiếu: báo cáo C10, Affiliate, AI, Child Panel, RBAC, đa ngôn ngữ, thông báo, Ticket, v.v.

## 6. Bảo toàn và khôi phục

- `docs/SMM_PHASE14_DELTA_SOURCE_CHANGES.patch`: **P13 → P14** (7 đường dẫn file, không ZIP).
- `docs/SMM_PHASE14_CUMULATIVE_SOURCE_CHANGES.patch`: **P1 → P14** (67 đường dẫn nguồn, không ZIP); áp dụng trực tiếp lên P1 đã giải nén.
- `docs/SMM_PHASE14_CHANGED_FILES.md`: danh sách 7 file được thêm/sửa.
- Thư mục mã đang làm việc: `/mnt/data/vnhost_smm_implementation/worktree/`.

**Chưa đạt 29/29. Không tạo ZIP cho đến khi hoàn thiện toàn bộ kế hoạch và nghiệm thu.**

# VNHOST V4.5.4 + SMMPANEL2 — Báo cáo triển khai P12

**Ngày ghi nhận:** 2026-11-22. **Phạm vi đã chốt:** C01–C10, A01–A12, X02–X08 (29 chức năng); loại trừ X01.

## 1. Xác minh và phục hồi mã

Đầu lượt P12, thư mục `worktree/` chỉ có tài liệu. Đã giải nén **1.851 mục** từ `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip` vào `worktree/`, sau đó áp dụng thành công `docs/SMM_PHASE11_CUMULATIVE_SOURCE_CHANGES.patch`. Các thay đổi P12 thực hiện trên file mã nguồn đã xác nhận, không sửa ZIP gốc, không tạo ZIP mới, không gửi mã nguồn lên môi trường production.

Để bảo toàn thay đổi liên phiên, `docs/SMM_PHASE12_CUMULATIVE_SOURCE_CHANGES.patch` là bản vá văn bản **tích lũy P1 → P12**. Đã chạy `git apply --check`, áp dụng thử lên P1 sạch, sau đó so sánh byte 15 file trọng yếu: **khớp hoàn toàn**. Bản vá thay đổi 58 file so với P1 (gồm các file P9–P11 đã phục hồi và P12).

## 2. Mã mới P12 (18 file thêm/sửa so với P11)

### C06/C08 — Quan sát trạng thái NCC, chỉ đọc và lưu bằng chứng

- `src/lib/smm/provider-status.ts`: chuẩn hóa Pending, Processing, Completed, Partial, Canceled, Failed, Unknown; giới hạn start_count/remains/charge; tuyệt đối không lưu JSON phản hồi nguyên bản, lỗi chứa secret hay API key NCC. Mã hash được tính từ trạng thái quan sát và trạng thái đơn nội bộ.
- `src/models/smm-provider-observation.model.ts`: lưu snapshot bằng chứng từng khi dữ liệu thay đổi, unique `(orderId, observationHash)`, thời gian xem lại, quyết định `TRACK / REVIEW / MATCHED`.
- `src/models/smm-order.model.ts`: chỉ thêm `pollLeaseUntil`, `lastProviderPollAt`, `lastProviderStatus` (không đổi tình trạng thanh toán/đơn canonical).
- `src/services/smm/reconciliation.service.ts`: đọc `status` từ NCC qua adapter HTTPS hiện có, có lease 60 giây chống poll đồng thời và lưu snapshot đã lọc. Đơn `qaSandbox` bị loại. Không import module giao dịch ví, không thay `SmmOrder.status`, `User.money`, `reservedMoney`, `SmmWalletOperation` hoặc `LogBalance`. Mọi kết quả cuối (Completed, Canceled, Partial), FAILED/UNKNOWN hoặc trạng thái NCC mâu thuẫn buộc quản trị viên đối soát thủ công.
- tRPC `adminSmm.reconciliationOrders`, `reconciliationObservations`, `pollProviderStatus` dùng `adminProcedure`; thao tác poll có rate limit và nhật ký admin.
- Giao diện `/adminPanel/smm/reconciliation`; thêm liên kết ở trang quản trị SMM.
- Cổng độc lập `SMM_STATUS_RECONCILIATION_ENABLED=false`, chỉ cho đọc NCC khi `SMM_MODE=live`, `SMM_STATUS_RECONCILIATION_ENABLED=true`, `SMM_CHECKOUT_ENABLED=false`. Không bật trong lượt này.

### C07 — Hủy đơn/Refill qua yêu cầu hỗ trợ **nội bộ**

- `src/lib/smm/aftercare.ts`: xét điều kiện đơn hủy: PROCESSING + NCC có nhận đơn + dịch vụ cho phép cancel; refill: COMPLETED/PARTIAL + NCC có nhận đơn + dịch vụ cho phép refill. Sandbox không được gửi yêu cầu.
- `src/models/smm-aftercare-request.model.ts`: tách request thành `PENDING/APPROVED/DECLINED`, audit nhân viên/ghi chú, unique partial index trên `(orderId,kind)` khi `status=PENDING` để chống hai tab gửi yêu cầu trùng.
- `src/services/smm/aftercare.service.ts`: xác nhận đơn thuộc đúng người dùng, tạo yêu cầu idempotent khi đang chờ, nhân viên xử lý bằng thao tác nguyên tử `findOneAndUpdate(status=PENDING)`. **Duyệt nội bộ KHÔNG gửi NCC, KHÔNG tự huỷ đơn và KHÔNG hoàn tiền**.
- tRPC: `smm.aftercareOrders`, `aftercareRequests`, `requestAftercare`, `adminSmm.aftercareRequests`, `reviewAftercare`.
- UI khách `/smm/aftercare`, quản trị `/adminPanel/smm/aftercare`; thêm link điều hướng.
- Cổng riêng `SMM_AFTERCARE_REQUESTS_ENABLED=false`; chỉ cho mutation khi `SMM_MODE=live` và flag `true`. Chưa bật.

### Preflight chỉ đọc

- `scripts/smm-observation-preflight.ts`: chỉ khi `SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY`, MongoDB không production, replica set hợp lệ; kiểm tra index unique `(orderId,observationHash)` của `smm_provider_observations` và index upstream của `smm_orders`. Không tạo index, collection hay sửa tiền.

## 3. Kiểm thử đã thực hiện

| Loại | Kết quả | Giới hạn |
|---|---|---|
| `node --experimental-strip-types --test tests/smm-*.test.mjs` | **56/56 PASS** | Logic thuần + static; không MongoDB thật |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** | Regression hiện có |
| `node scripts/marketplace-static-smoke.cjs` | **PASS** | Bề mặt API, ngành hàng liên quan |
| `node scripts/marketplace-parse-check.cjs` | **1.041 file TypeScript/TSX, 0 parse errors** | Không phải kiểm tra typecheck |
| Patch P12 replay trên P1 sạch | **PASS** | `git apply --check`, áp dụng thật, đối chiếu byte 15 file |

**Chưa thực hiện** `npm run typecheck`, `npm run build` vì thiếu `node_modules`; chưa có MongoDB staging replica set hoặc NCC staging. Chưa nghiệm thu UI runtime, unique index thực tế, race conditions database, response NCC thực tế hay xử lý tài chính production.

## 4. Giới hạn và các bước tiếp theo

- **C06 và C07 vẫn chỉ hoàn thành một phần**: chưa có worker tự đồng bộ; chưa có `add`, `cancel`, `refill` thật; chưa tự quyết toán tiền, chưa có quyền xử lý `Partial` production.
- P11 QA transaction vẫn chỉ dùng qua CLI thủ công và bị khóa bởi 5 điều kiện môi trường; không bị nối vào tRPC/API khách.
- Không xuất khóa NCC, thông tin `.env` hay dữ liệu SQL người dùng thật trong patch mới.
- Để mở tính năng phải chạy migration index được review trên staging, chạy `scripts/smm-observation-preflight.ts`, kiểm thử MongoDB/NCC và hoàn tất `typecheck/build`.
- Danh sách 29 chức năng vẫn còn nhiều phần chưa có mã hoặc chưa nghiệm thu: worker dispatch an toàn, refund, API ghi, scheduled/dripfeed/bulk execution, affiliate, thông báo, AI, ticket, import, child panel, RBAC, sessions, dynamic menu, i18n, retention, impersonation. Không gộp các chức năng **chỉ có báo cáo cũ** thành “hoàn thành”.

## 5. Khôi phục khi worktree mất mã

Giải nén bản P1 đã có vào thư mục sạch, rồi chạy `git apply <đường dẫn tới SMM_PHASE12_CUMULATIVE_SOURCE_CHANGES.patch>` từ thư mục gốc dự án. **Không áp dụng cả P11 và P12** vì bản P12 đã bao gồm P11. Không tạo ZIP mới trước khi nghiệm thu đủ 29/29 chức năng.

# VNHOST V4.5.4 + SMMPANEL2 — Tiến độ tiếp tục: API chỉ đọc và kế hoạch đơn

**Thư mục làm việc:** `/mnt/data/vnhost_smm_implementation/worktree/`.
**Trạng thái:** ĐANG TRIỂN KHAI, CHƯA HOÀN TẤT 29/29. **Không tạo ZIP**, không deploy, không nhập dữ liệu và không chạy NCC/DB thật.

## Mã nguồn đã thêm/thay trong lượt này

### C09 — API SMMv2, chỉ đọc (chưa hoàn thành C09)

- `src/lib/smm/agency-api.ts`: giao kèo cho phép `services`, `balance`, `status`; phân loại trạng thái, kiểm tra ID đơn, tính số dư, xác minh nguồn IP từ proxy đáng tin cậy.
- `src/models/smm-api-credential.model.ts`, `src/models/smm-api-usage.model.ts`: khóa chỉ dành cho SMM, hash SHA-256, hạn dùng, rate limit per-key MongoDB.
- `src/services/smm/api-credential.service.ts`: tạo (hiển thị một lần), liệt kê, thu hồi và xác thực khóa; **không kế thừa** khóa `*` của `/api/agency/*`.
- `src/services/smm/agency-read.service.ts`: danh mục theo hạng giá, số dư khả dụng VNHOST, truy vấn trạng thái chỉ theo đơn thuộc khách.
- `src/app/api/v2/route.ts`: POST form 8 KiB tối đa, hạn chế hành động đọc; GET 405; các action ghi đều trả lỗi.
- `src/trpc/routers/smm.router.ts`: thủ tục quản lý khóa thuộc người dùng; không thêm public mutation cho đơn.
- `src/app/smm/api/page.tsx`: trang tạo/thu hồi khóa; khóa gốc chỉ xuất hiện ngay sau khi tạo.
- `src/services/smm/catalog.service.ts`: bổ sung category và dripfeed flag trong danh mục (chỉ danh mục được bật/duyệt).
- `scripts/smm-db-preflight.ts`: bổ sung kiểm tra unique index cho dữ liệu API.

**Chưa có:** API `add`, `cancel`, `refill`, `refill_status`, numeric service/order aliases, compatibility test với hệ đại lý thật, integration test với DB + proxy và log kiểm toán có bảo đảm.

### A01/A02/A03 — Xem trước đặt lịch, Dripfeed, Bulk (chưa hoàn thành)

- `src/lib/smm/order-plan.ts`: chia số lượng thành các lần có thời điểm rõ ràng, bảo toàn tổng, kiểm tra min/max của từng đơn con, chống link trùng, giới hạn tối đa 20 link × 20 đợt (tổng tối đa 200 đơn con), tối đa 90 ngày.
- `src/services/smm/order-plan.service.ts`: báo giá **trên từng đơn con**, sử dụng giá gốc, tỷ giá và hạng giá VNHOST đang cấu hình; kiểm tra quyền Dripfeed của dịch vụ.
- `src/trpc/routers/smm.router.ts`: `planBatch` chỉ đọc, user authentication qua `protectedProcedure`.
- `src/app/smm/plan/page.tsx`: giao diện cho khách xem từng lần chạy, số lượng và giá; nút đặt hàng luôn bị vô hiệu hóa.
- `src/app/smm/page.tsx`: liên kết đến trang API và xem trước kế hoạch.

**Chưa có:** giữ ngân sách batch, ghi job trong transaction, worker có scheduler, xử lý thứ tự/chia tiền/timeout NCC, xác nhận thanh toán hay gửi đơn thật.

### Kiểm tra hồi quy và cấu hình an toàn

- Tạo `.env.example` **chỉ có các cờ mẫu mặc định tắt, không chứa bí mật**. Bản sao worktree trước đó thiếu file này, khiến một test Marketplace báo ENOENT. Đã chạy lại toàn bộ test Marketplace thành công.
- `SMM_MODE=disabled` và `SMM_API_READ_ENABLED=false` là mặc định. Không có route thực hiện thanh toán hoặc gọi `add` NCC trong phần mới.

## Kết quả kiểm thử thực tế

| Bài kiểm tra | Kết quả | Giới hạn |
|---|---|---|
| `npm run test:smm` | **39/39 PASS** | Unit/pure logic + static assertions, không gọi DB/NCC |
| `npm run test:marketplace` | **175/175 PASS** | Unit/static; thêm preflight 18 file, 6 router và scan cú pháp 1.031 source files |
| TypeScript transpile 14 file trong lượt sửa đầu | **14/14 PASS** | Chỉ cú pháp, không xác minh kiểu dữ liệu |
| `npm run typecheck` | **CHƯA PASS** | Thiếu `node_modules` (`mongoose`, Next, Node typings...) |
| `npm run build` | **CHƯA CHẠY** | Thiếu dependencies; không khẳng định production build |
| MongoDB replica set + NCC API | **CHƯA THỬ** | Không có staging MongoDB/NCC đã xác thực |

## Rào chắn phải giữ đến khi nghiệm thu

- Không đổi bảng đơn Hosting, VPS, Domain, Marketplace, code source hay các route agency.
- Không mở live checkout hoặc automatic refund chỉ vì API đọc trạng thái NCC báo terminal; hiện trạng thái quan sát NCC và trạng thái tài chính được tách biệt.
- Không tái sử dụng JWT agency `*` cho SMM API; khóa SMM chỉ cấp quyền đọc đến khi kiểm thử tài chính và quyền hoàn chỉnh.
- Giữ `.env`/API key NCC ngoài mã nguồn. `SMM_TRUST_X_REAL_IP` mặc định false; chỉ bật nếu có proxy được quản lý chặt.
- `.env.example` được tạo lại để kiểm thử, nhưng **không phải bộ cấu hình đầy đủ của VNHOST**; môi trường chạy thật vẫn cần cấu hình đã kiểm định của phiên bản gốc.

## Bước tiếp theo

1. C05/C06: thử thật MongoDB replica set, wallet/coupon transaction và workflow đối soát hai người duyệt.
2. C09: thiết kế numeric alias/compatibility, audit và quản lý khóa dưới tenant trước khi mở REST `add`/`cancel`/`refill`.
3. A01/A02/A03: job scheduling durable, reservation batch/child ledger idempotent, worker thử với NCC giả và lỗi timeout.
4. A04, A06–A12, X02–X08: chỉ triển khai theo phạm vi 29 mục, mỗi mục có test và bảo vệ hồi quy.
5. Chỉ khi **29/29** đủ mã và nghiệm thu build/DB/NCC/security mới đóng ZIP tổng hợp mới, theo đúng yêu cầu người dùng.

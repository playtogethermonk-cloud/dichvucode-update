# VNHOST V4.5.4 + SMMPANEL2 — P45, bước 1: live checkout/outbox

## Mục tiêu và phạm vi thực hiện

P45 bắt đầu chuyển SMM từ ứng dụng chỉ đọc/QA sang luồng sản xuất. **Không** có giao dịch tiền thật hoặc gọi API NCC thật trong lần soạn mã này, vì chưa được cung cấp khóa NCC, MongoDB production, dữ liệu thử nghiệm NCC và không thể chạy build npm đầy đủ ở môi trường tạo ZIP. Mã nguồn mới là một bước triển khai thực sự, **không được tuyên bố production-ready**.

## Thay đổi mã nguồn

- `src/lib/smm/live-dispatch.ts`: gate production (NODE_ENV, SMM_MODE, checkout, outbound send, allowlist và secret), idempotency fingerprint, phân loại kết quả NCC, bearer so sánh constant-time.
- `src/services/smm/live-provider-write.ts`: adapter HTTPS/TLS thật cho `add`, `cancel`, `refill`, DNS/IP public allowlist, pin DNS, POST form, giới hạn kích thước/timeouts; **không tự retry lệnh ghi NCC**.
- `src/models/smm-live-dispatch.model.ts`: outbox mới với unique orderId; trạng thái PENDING → CLAIMED → UPSTREAM_ACCEPTED → SETTLED hoặc UNKNOWN; chụp `externalServiceId` khi tạo đơn.
- `src/services/smm/live-checkout.service.ts`: đặt đơn Default, chốt giá trên server, giữ tiền ví + tạo order + journal + outbox trong cùng MongoDB transaction; worker claim 1 lần, gửi NCC, ghi bằng chứng NCC, quyết toán CAPTURE/LogBalance trong transaction. `CLAIMED`/`UNKNOWN` không tự gửi lại.
- `src/trpc/routers/smm-live.router.ts` + `_app.ts`: API đặt đơn đã xác thực, giới hạn tần suất; danh sách đơn theo chủ ví.
- `src/app/api/internal/smm/live-dispatch/route.ts`: HTTP POST cron nội bộ yêu cầu bearer bí mật, không chấp nhận GET.
- `src/app/smm/page.tsx`: form link đích và nút đặt đơn thật khi đã đủ cấu hình, giữ idempotency key khi thử lại; coupon chưa được quyết toán trong live nên bị khóa tại checkout.
- `scripts/smm-p45-create-live-indexes.ts`: migration **có ACK** dành cho collection live mới, kiểm tra các unique index tài chính gốc và replica set trước khi tạo index.
- `tests/smm-p45-live-dispatch.test.mjs`: 6 bài kiểm thử mới. Cập nhật bài kiểm thử UI coupon từ giả định 'luôn disabled' sang kiểm tra không cho mua khi dùng coupon chưa hỗ trợ.

## Kiểm thử tại môi trường tạo ZIP

- `npm run test:smm:offline`: **352/352 PASS**.
- `node --test tests/marketplace-*.test.mjs`: **175/175 PASS**.
- `node scripts/marketplace-static-smoke.cjs`: PASS.
- `node scripts/marketplace-parse-check.cjs`: **1147 TS/TSX, 0 lỗi cú pháp**.
- Chưa thể chạy `npm ci`, `npm run typecheck`, `npm run lint` hoặc `npm run build` cục bộ do không có node_modules và container không truy cập npm registry. Build P44 đã PASS trên GitHub nhưng **không đại diện kết quả build P45**.
- Chưa chạy MongoDB transaction P45 thật, NCC sandbox hoặc giao dịch production; cần CI và staging bằng secrets trong môi trường triển khai.

## Cấu hình `.env`

ZIP có file `.env` root theo yêu cầu với cấu hình P45 live cho những luồng đã triển khai, **không chứa** khóa thật. Thay các biến quan trọng, áp migration và chạy thử trước khi triển khai. `.env` nằm trong `.gitignore` và tuyệt đối không commit GitHub; kiểm tra `repo:preflight` cố ý chặn mọi `.env` trong cây repo và phải chạy trên bản source được lọc `.env`.

## Trạng thái chức năng

29/29 chức năng đã có mã ở mức độ khác nhau; P45 bắt đầu xử lý C01/C04/C05/C06 bằng luồng production riêng. **0/29 được công nhận nghiệm thu đầu-cuối production**, **29/29 còn phải nghiệm thu hoặc hoàn thiện**. Chưa triển khai luồng auto cancel/refill, đối soát status với checkout bật, hoàn tiền production, coupon settle, dripfeed/live worker các chức năng mở rộng. Xem `docs/SMM_P45_LIVE_ROLLOUT.md`.

## P45 bước 2 — Quan sát trạng thái NCC live (bổ sung)

Bổ sung `src/lib/smm/live-status.ts`, `src/services/smm/live-status.service.ts`, `src/app/api/internal/smm/live-status/route.ts`. API `POST` dùng bearer secret **riêng**; worker đọc tối đa 5 đơn có `SmmLiveDispatch=SETTLED`, `SmmOrder.status=PROCESSING`, đã CAPTURE; chỉ gọi API NCC action `status`. Trạng thái terminal/mơ hồ lưu chứng cứ có whitelist, pause đọc thêm và đưa vào danh sách kiểm toán, **không thay đổi tiền hay trạng thái đơn**. Bổ sung UI Admin xem ngoại lệ `CLAIMED`/`UNKNOWN`/`UPSTREAM_ACCEPTED`, quan sát live có RBAC, hiển thị trạng thái gần nhất trong danh sách đơn khách hàng. Migration P45 bổ sung unique index cho snapshot NCC. Các test mới kiểm tra khóa cấu hình, token, no-wallet-writes, API chỉ POST và ưu tiên xử lý tình huống NCC ambiguous.

**Chưa nghiệm thu 29/29**: Đây là hoàn thiện thêm một đường read-only production, chưa có hoàn tiền live/hậu mãi live, thử NCC thật, hoặc build GitHub của P45. Không được khẳng định bản ZIP đã production-ready.

# VNHOST V4.5.4 + SMMPANEL2 — P45 bước 8

**Trạng thái: SOURCE TRIỂN KHAI / CHƯA NGHIỆM THU PRODUCTION.** Đây là bản tích lũy từ P45.7; không thay thế kết quả thử giao dịch NCC thật.

## Khắc phục lỗi luồng gửi NCC

- `src/services/smm/live-checkout.service.ts`: thay hai thao tác độc lập `PENDING -> CLAIMED` và `RESERVED -> SUBMITTING` bằng một `session.withTransaction` với `readConcern: snapshot`, `writeConcern: majority`. Nếu dữ liệu đơn hoặc chứng cứ RESERVE/giữ ví không hợp lệ, **chỉ intent lỗi bị QUARANTINED trong transaction; đơn và ví giữ nguyên**, không gửi NCC. Tránh để một intent lỗi chặn toàn bộ hàng đợi. Nếu có race trong CAS đổi trạng thái thì cả transaction rollback. Không cho HTTP NCC chạy bên trong transaction.
- Chỉ khi transaction đã commit, worker mới xác minh supplier/dịch vụ và có thể gọi một lần `add`. Crash sau commit vẫn không kích hoạt gửi lặp; trạng thái cũ được giữ để hai admin đối soát theo quy trình P45.3.
- `scripts/smm-p45-wallet-interop-ci.ts`: mở rộng kiểm thử MongoDB thật trên `127.0.0.1`, rs0, DB CI riêng với các kịch bản: claim nguyên tử, cách ly hồ sơ thiếu đơn/chứng cứ RESERVE sai mà không làm gián đoạn các đơn khác, mô phỏng phản hồi NCC ACCEPTED đã được lưu, `CAPTURE` thực vào ví giả + `LogBalance`, idempotency sau CAPTURE và cạnh tranh ví VNHOST. Script không gọi HTTP NCC hoặc sử dụng tiền khách hàng thật.
- `tests/smm-p45-atomic-worker-claim.test.mjs`: ba chốt kiểm thử hồi quy; cập nhật kiểm thử P45.7 cho luồng quyết toán synthetic không gửi HTTP.

## Kiểm toán dependency thực tế

- Chạy GitHub Actions `VNHOST - dependency security audit and noncommitting lockfile remediation candidate` trên lockfile gốc (trùng với P45.7) tại workflow run `45339404600`.
- Trước sửa: `npm audit` báo **15 lỗ hổng tất cả dependencies** (1 low, 10 moderate, 3 high, 1 critical); `npm audit --omit=dev` báo **9 lỗ hổng production** (1 low, 4 moderate, 3 high, 1 critical). Nhóm cần cập nhật gồm `next`, `nodemailer` và chuỗi `postcss`/`sharp`.
- Workflow `45340789525` **đã PASS** trên ứng dụng P44 khi thử `next@16.4.6`, `eslint-config-next@16.4.6`, `nodemailer@10.6.1`: SMM/Marketplace, typegen, TypeScript, ESLint và full Next.js production build đều exit 0. Sau bản vá, `npm audit --omit=dev` còn 5 lỗ hổng (1 low, 4 moderate, **0 high, 0 critical**), còn 11 lỗi nếu tính dev. Lockfile ứng viên đạt đã được đưa vào source P45.8. **Lưu ý**: build qua CI trên mã P44 không chứng minh mã P45.8 build thành công. Bản ứng viên thứ hai cập nhật thêm `@simplewebauthn/server@13.3.3` và chuyển `shadcn` sang devDependencies đã xác nhận qua `npm audit --omit=dev` **0 lỗ hổng production (0 low, moderate, high, critical)**; audit tất cả dependencies còn 10 lỗ hổng mức moderate của các công cụ dev. Lượt typecheck/build đầu của ứng viên thứ hai báo đúng **một lỗi kiểu `Uint8Array<ArrayBufferLike>` của `src/services/passkey.service.ts`**. Đã sửa kiểu trả về thành `Uint8Array<ArrayBuffer>` và kiểm thử lại qua GitHub Actions, chờ chứng nhận cuối; mã source P45.8 đã áp dụng lockfile ứng viên. Chưa thể khẳng định build P45.8 đã đạt vì source chưa được nhập lên CI.

## Kiểm thử và giới hạn

- `npm run test:smm:offline`: **401/401 PASS**.
- `npm run test:marketplace`: **175/175 PASS**.
- Quét cú pháp TS/TSX: **0 lỗi parse**; *không tương đương* TypeScript typecheck.
- `npm ci --offline` không chạy được do thiếu gói trong cache cục bộ; **P45.8 chưa có Next.js production build CI** vì GitHub main còn đang lưu mã P44 và workflows, chờ nhập ZIP P45.
- MongoDB replica set CI P45.8 đã viết bài test nhưng **chưa chạy trên mã P45.8**. NCC sandbox/production thật, rollback đa dịch vụ, webhook, hậu mãi và tính năng mở rộng vẫn chưa nghiệm thu toàn bộ.
- Giữ **0/29 tính năng được nghiệm thu production đầy đủ**; 29/29 còn cần kiểm chứng/hoàn thiện. Không bật vận hành tài chính thật khi chưa kiểm tra xong các cổng bắt buộc.

## Cấu hình `.env` có sẵn trong ZIP

- `.env` mới là cấu hình vận hành LIVE với `NODE_ENV=production`, `SMM_MODE=live`, checkout/worker/API như các giai đoạn P45, hạn mức API và giá trị credential cần điền từ secrets manager; **không chứa API key NCC/mật khẩu MongoDB/worker token thật**.
- Workflow nhập ZIP bắt buộc xóa `.env` trước khi chạy preflight và tuyệt đối không đưa file này lên GitHub.
- Trước khi vận hành, xác minh backup/rollback, MongoDB replica set, index migration, NCC allowlist, worker bearer tokens, reverse proxy trusted header và giao dịch đầu-cuối. Cờ live trong file cấu hình không thay thế các bước này.

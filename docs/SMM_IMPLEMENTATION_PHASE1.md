# Bàn giao code – VNHOST V4.5.4 + SMMPANEL2 (đợt 1: P0/P1)

Nguồn đối chiếu: `VNHOST_MARKETPLACE_V454_VANCHUNGDEV_WITH_ENV_SOURCE.zip` và `smmpanel2.zip`; phạm vi đã chốt: **C01–C10, A01–A12, X02–X08; loại trừ X01**.

## Tình trạng thực tế

Đây là **mốc triển khai đầu tiên**, KHÔNG phải 29 chức năng hoàn thiện. Không triển khai lên máy chủ thật, không chạy migration DB, không gọi NCC có token thật và không sửa ZIP gốc. Code được tạo trong bản sao VNHOST với `.env` gốc đã được loại khỏi gói bàn giao.

### Đã có code hoạt động về mặt cấu trúc và kiểm tra logic đơn vị

- **C01 (bước đầu):** model NCC và tRPC quản trị create/update/list/test; API key được mã hóa bằng cơ chế VNHOST AES-GCM; `enabled=false` khi tạo; không trả key về browser; API request sử dụng HTTPS, DNS kiểm tra public IP, DNS pinning, không tự follow redirect, giới hạn kích thước/timeouts; yêu cầu `SMM_PROVIDER_HOST_ALLOWLIST` chính xác hostname.
- **C02 (bước đầu):** đồng bộ `services`, phát hiện dữ liệu lỗi/trùng, upsert category/service có unique index, đồng bộ có lease, đánh dấu dịch vụ không còn trong catalog; mọi dịch vụ mới `visible=false` để kiểm duyệt.
- **C03 + X02 (bước đầu):** báo giá từ giá NCC, tỷ giá VND và tỷ suất markup, dùng `BigInt` với tối đa 12 chữ số thập phân, làm tròn lên VND; chưa có FX feed hoặc lịch sử snapshot cho giao dịch.
- **C04 (giao diện thử nghiệm):** trang `/smm` để xem danh mục và giá tham khảo theo số lượng; nút đặt đơn bị khóa. Không thực hiện mua.
- **C08 (một phần):** trang `/adminPanel/smm` quản trị catalog/NCC, kiểm tra kết nối, đồng bộ và duyệt hiển thị; chưa quản trị đơn hàng.
- **P0 (một phần):** `SMM_MODE` mặc định `disabled`; `mock` chỉ đọc; trạng thái live P1 CHỈ CÓ hành động đọc danh mục/số dư/trạng thái; không có API ghi NCC; các mutation có rate-limit và dùng auth admin VNHOST; có log hành động admin.
- **C05/C06/A01/A02 (chỉ chuẩn bị schema):** model `SmmOrder`, `SmmWalletOperation` và `SmmJob` được tạo nhưng **chưa có logic tiền, worker hoặc đặt đơn**. Không báo là đã hoàn thành chức năng.

### Chưa triển khai hoặc chưa hoàn tất

- **C05:** reserve/capture/release/refund từ ví VNHOST, transaction/ledger chống trùng, mua đơn thực.
- **C06–C10:** đồng bộ tiến độ và hoàn tiền thật, refill/hủy, màn hình admin orders đầy đủ, REST chuẩn SMMv2, báo cáo tài chính. C08 chỉ có màn hình NCC/catalog.
- **A01–A12:** toàn bộ tiện ích nâng cao (giá nhiều cấp, đặt lịch, dripfeed, bulk, AI comment, AI tư vấn, email/Telegram, coupon/affiliate, ticket, import MySQL, Child Panel, manual-order API) chưa hoàn tất.
- **X03–X08:** đa ngôn ngữ, RBAC chi tiết, quản lý phiên mới, theme/menu động, retention/UTM, delegated session chưa hoàn tất. X02 mới chỉ có tính FX trong báo giá.
- **X01:** không triển khai theo lựa chọn.

## Thêm cấu hình ở máy chủ (tự nhập, không đưa giá trị thật vào ZIP)

```dotenv
# Mặc định tắt. Chỉ bật mock trong môi trường thử nghiệm.
SMM_MODE=disabled
# Chỉ hostname NCC đáng tin, danh sách cách nhau bởi dấu phẩy.
SMM_PROVIDER_HOST_ALLOWLIST=smm.example.com
# Dùng ENCRYPTION_KEY hiện hành của VNHOST. Không đặt key mới khi đang có dữ liệu mã hóa.
# ENCRYPTION_KEY=... (đã quản lý ở môi trường VNHOST)
```

Chế độ `SMM_MODE=mock` cho phép tạo provider/demo, đồng bộ hai dịch vụ mô phỏng, kiểm thử giá và UI, **không gửi bất cứ yêu cầu tới NCC thật**. Khi bật `live`, P1 chỉ cho phép các action đọc NCC; ghi đơn thật luôn bị khóa bất kể flag. Để hiển thị dịch vụ, admin cần tạo NCC, kích hoạt NCC, đồng bộ, rồi duyệt từng dịch vụ.

> Không tự bật `live` khi chưa xác nhận TLS/dải IP egress/ACL, key thương mại, tỷ giá và giới hạn NCC. Không nhập trực tiếp `smmv2.sql` vào cơ sở dữ liệu chính, vì chứa cả dữ liệu vận hành và bí mật.

## Những file đã thêm

- `src/lib/smm/core.ts`, `src/lib/smm/network.ts`
- `src/models/smm-{provider,category,service,order,wallet-operation,job}.model.ts`
- `src/services/smm/provider-client.ts`, `src/services/smm/catalog.service.ts`
- `src/trpc/routers/{smm,admin-smm}.router.ts`
- `src/app/smm/page.tsx`, `src/app/adminPanel/smm/page.tsx`
- `tests/smm-core.test.mjs`, `tests/smm-static.test.mjs`
- `docs/SMM_IMPLEMENTATION_PHASE1.md`

## Những file VNHOST cũ sửa tối thiểu

- `src/trpc/routers/_app.ts`: đăng ký `smm` và `adminSmm` (router cũ không thay đổi).
- `src/components/admin/admin-menu-config.ts`: thêm một đường dẫn quản trị SMM.
- `package.json`: thêm script `test:smm` (không đổi dependency).

Các file tài chính/đăng nhập/API Agency cũ không bị chỉnh sửa trong đợt này.

## Kiểm chứng đã làm

- `node --experimental-strip-types --test tests/smm-*.test.mjs`: **9/9 PASS** tại môi trường làm việc dùng Node v22.
- TypeScript transpile syntax check: **16/16 file TS/TSX** tại thời điểm kiểm tra, với TypeScript global; không phải typecheck đầy đủ.
- `npm ci --offline --ignore-scripts`: **không thành công** vì npm cache không đủ gói; npm registry không thể được phân giải DNS. Chưa thể chạy `npm run typecheck`, `npm run build`, integration test MongoDB, SSRF egress thực tế và UI.

### Khi chạy trong môi trường có đủ dependency

```bash
npm ci
npm run test:smm
npm run typecheck
npm run build
```

Chỉ khi PASS tất cả kiểm thử mới đưa tiếp vào staging; sau đó cần chạy regression của VNHOST cũ và smoke test mock MongoDB. Khuyến nghị giữ feature flag tắt cho đến khi C05–C09 và kế toán được nghiệm thu.

## Các vấn đề kỹ thuật sẽ xử lý ở đợt kế tiếp

1. **Không trừ tiền/đặt thật ở đợt này.** C05 cần transaction/unique business key trước khi gọi NCC, có reconciler cho trường hợp `UNKNOWN_UPSTREAM`.
2. C06/C07 phải xử lý trạng thái đến muộn, Partial/cancel/refill và chỉ hoàn tiền một lần.
3. X04 cần RBAC server-side: hiện router SMM admin đang dùng `adminProcedure` (superadmin VNHOST cũ) nên vẫn chưa hỗ trợ nhân viên cấp thấp.
4. X05 cần session registry và step-up; chưa thay đổi cookie/JWT hiện có.
5. A11 cần tenantId ở mọi query, tenant isolation test và mô hình domain/SSL. Không coi Child Panel PHP cũ là provisioning sẵn dùng.
6. A10 import MySQL chỉ qua dry-run và mapping có kiểm soát, tuyệt đối không nhập key/password và số dư cũ.
7. C03 cần bổ sung bảng giá theo cấp và FX snapshot bất biến khi có thanh toán; việc sửa tỷ giá NCC hiện tại không tự động cập nhật lịch sử vì chưa có đơn SMM.
8. Chưa dùng Semgrep cloud scan để tránh gửi mã nguồn riêng tư ra ngoài mà chưa có kết nối/repo phù hợp.

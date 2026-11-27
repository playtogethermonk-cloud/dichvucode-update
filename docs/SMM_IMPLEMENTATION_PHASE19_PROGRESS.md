# VNHOST V4.5.4 + SMM — P19 (Đợt 2/4 trong 11 chức năng chưa có mã ở P17)

**Ngày:** 2026-11-22 · **Nguồn nền:** P18 đã có trong worktree; 3 hạng mục mới P19: X04, A12, A10.

## Công việc đã có mã trong P19

### X04 — phân quyền Admin SMM

- Bổ sung `SmmAdminAssignment` với vai trò OWNER (ngầm định với admin cũ chưa gán), MANAGER, OPERATIONS, SUPPORT, AUDITOR; quyền theo thao tác catalog/pricing/orders/aftercare/reports/access/import.
- Các procedure của `adminSmmRouter` kiểm tra permission ở **server**, ngoài điều kiện `admin === 1` VNHOST hiện hữu. Không cấp quyền admin cho người dùng thường.
- Trang `/adminPanel/smm/access` cho OWNER gán vai trò hẹp hơn cho admin khác; không cho tự gán, không cấp OWNER qua giao diện.
- **Giới hạn:** RBAC mới áp dụng cho module admin SMM; chưa thay toàn bộ admin VNHOST, chưa thử trên MongoDB thật, chưa có cơ chế vận hành đa-root/thu hồi khẩn cấp. Tài khoản admin cũ **không được gán** vẫn có quyền OWNER SMM tương đương hành vi cũ để tránh khóa vận hành.

### A12 — API quản trị xử lý đơn thủ công (staging / chỉ yêu cầu rà soát)

- Endpoint `GET/POST /api/internal/smm/manual-orders` nhận Bearer secret riêng tối thiểu 32 ký tự.
- GET đọc tối đa 30 đơn **`qaSandbox:true`**; POST chỉ tạo bản ghi `FLAG_FOR_REVIEW` bất biến, idempotent theo `(orderId, requestId)`; không thay đổi status đơn, số dư, NCC hay đơn production.
- Bắt buộc `NODE_ENV=development`, `SMM_MODE=mock`, `SMM_CHECKOUT_ENABLED=false`, `SMM_MANUAL_API_ENABLED=STAGING_ONLY_I_ACCEPT`, tên MongoDB chứa hậu tố staging/test/qa và khớp kết nối thực, riêng `SMM_MANUAL_API_SECRET`.
- **Giới hạn:** chưa có API lấy/cập nhật đơn production, chưa có service-account RBAC/đối tác, chưa nghiệm thu transaction/index staging. Chỉ có mức mã một phần.

### A10 — chuyển dữ liệu SMMPANEL2 chọn lọc vào vùng chờ duyệt

- `scripts/smm-legacy-sanitize.py`: đọc riêng `smmv2.sql` từ `smmpanel2.zip` hoặc file SQL, phân tích các INSERT `categories`/`services` bằng parser không thực thi; chỉ cho phép trường cần thiết; xóa HTML/control chars; không đưa user/đơn/tiền/tokens/secret vào JSON.
- Kiểm tra nguồn kèm P19 với `--supplier-id 1`: **97 danh mục, 691 dịch vụ nguồn, 90 danh mục + 675 dịch vụ hợp lệ và 16 bản ghi loại**. Đây là một nhóm NCC cụ thể trong bản SQL, không khẳng định toàn bộ dữ liệu của tất cả NCC đã được nhập.
- `scripts/smm-legacy-import-staging.ts`: `--dry-run` không kết nối DB; `--apply`/`--rollback` chỉ với cổng staging được xác nhận, MongoDB replica set và unique index, lưu vào **`smm_legacy_staged_rows`** với trạng thái REVIEW, không đẩy lên `smm_services` hay ví.
- **Giới hạn:** chưa chạy `--apply`/`--rollback` trên MongoDB staging thật, chưa thiết kế quy trình duyệt và chuyển dữ liệu đã kiểm định sang catalog bán hàng, chưa import lịch sử người dùng/đơn hoặc cân đối số dư.

## Kiểm thử thực hiện

- `node --experimental-strip-types --import ./scripts/smm-native-ts-loader.mjs --test tests/smm-*.test.mjs`: **114/114 đạt** (gồm 13 ca P19).
- `node --test tests/marketplace-*.test.mjs`: **175/175 đạt**.
- `node scripts/marketplace-static-smoke.cjs`: đạt.
- `node scripts/marketplace-parse-check.cjs`: **1.083** TS/TSX parse, 0 lỗi.
- `python -m unittest discover -s tests -p test_smm_legacy_sanitize.py -v`: **3/3 đạt**.
- `tsc --noEmit --skipLibCheck --strict --target es2020 --module esnext --moduleResolution bundler src/lib/smm/core.ts src/lib/smm/admin-rbac.ts src/lib/smm/legacy-import.ts`: đạt.
- **Chưa xác nhận:** `npm ci`, `npm run typecheck`, `npm run build` toàn dự án, replica set thật, NCC staging, phân quyền runtime trên DB thực tế, import staging thật.

## Tiến độ 29 chức năng sau P19

| Trạng thái | Số lượng | Nhóm |
|---|---:|---|
| Hoàn thành & nghiệm thu đầy đủ | **0/29** | Chưa có |
| Có mã một phần, chưa nghiệm thu | **24/29** | C01–C10, A01–A10, A12, X02–X04 |
| Chưa triển khai theo đúng yêu cầu | **5/29** | A11, X05, X06, X07, X08 |

Riêng 11 chức năng chưa có mã ở P17: **6/11 đã bắt đầu có mã (3 ở P18 + 3 ở P19), 5/11 chưa bắt đầu**.

**Đợt 3/4 tiếp theo:** X05, X06, X07. **Đợt 4/4:** A11, X08.

## Ranh giới an toàn

- Không kết nối nhà cung cấp để gửi lệnh đặt đơn/hủy/refill. Không mở checkout production và không nhập dữ liệu ví từ SQL cũ.
- Những bản ghi staging A10 không thể xuất hiện trong catalog SMM đang bán.
- Không đóng gói `.env`, khóa bí mật, dữ liệu đã trích xuất từ SQL hoặc mã nguồn PHP SMMPANEL2.
- P19 là bản source để tiếp tục phát triển, không phải release được nghiệm thu vận hành. Cần kiểm tra thông tin bí mật và các dependencies trong môi trường triển khai riêng.

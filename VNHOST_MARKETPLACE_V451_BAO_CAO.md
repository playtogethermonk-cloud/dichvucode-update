# VNHost Marketplace V4.5.1 — Báo cáo sửa lỗi GitHub Build

**Nguồn:** `VNHOST_MARKETPLACE_V45_SOURCE.zip` và ZIP log GitHub `vnhost-v45-test-logs.zip` (bên trong có thêm lớp ZIP; đã đọc `test-logs/*`).  
**Phạm vi:** sửa mã nguồn trên bản sao offline, không kết nối database và không triển khai production.  
**Mục tiêu:** khắc phục lỗi phát sinh khi build, giảm lỗi TypeScript và cải thiện khả năng chẩn đoán trong GitHub Actions, giữ nguyên các chức năng V4.5.

## I. Kết quả log gốc do người dùng gửi

- `npm ci`: thành công (870 packages trên GitHub runner).
- `test:marketplace`: **146/146** đạt.
- `typecheck`: **138 lỗi / 34 file**, nhiều nhất ở `marketplace-extensions.router.ts`, `community.router.ts` và UI nhà cung cấp.
- `lint`: **2.514 errors + 5.127 warnings**, bao gồm nhiều file JS minified bên thứ ba trong `public/cpanel-assets`.
- `build`: Webpack compile thành công, dừng khi `Collecting page data` với lỗi **`MONGODB_URI is not defined in environment variables`** do khởi tạo module DB.

## II. Thay đổi ở V4.5.1

### 1. Chống lỗi import-time trong build

- `src/lib/db.ts`: chuyển yêu cầu `MONGODB_URI` vào `connectDB()`. Không thử kết nối database lúc Next.js import route hoặc thu thập cấu hình trang. **Runtime vẫn bắt buộc URI hợp lệ**.
- `src/lib/api-jwt.ts`: chuyển yêu cầu `JWT_SECRET` (tối thiểu 32 ký tự) vào thao tác ký/xác minh JWT thực tế, tránh một lỗi import-time tiếp theo. **Không cung cấp khóa mặc định, không giảm bảo mật**.
- **Không** đưa URI database production hoặc khóa JWT vào workflow/build để vượt lỗi.

### 2. Sửa kiểu dữ liệu theo lỗi GitHub

- Zod 4: dùng `.prefault({})` thay vì `.default({})` khi các trường con đã có default và đầu vào `{}` cần được parse.
- tRPC: chuẩn hóa ID người đăng nhập cho Marketplace, lỗi callback `onError`, các query `useQuery({ ...queryOptions, enabled })`.
- MongoDB/Mongoose: định nghĩa các model Community chưa được type đầy đủ, trường timestamp, thứ tự sort, bulkWrite có status literal và dữ liệu mã hóa, migration preflight dùng `_id` string.
- API nhà cung cấp: chỉ rõ kiểu dữ liệu preview thay vì suy luận `any[]`, bổ sung import User.
- Cart: đồng nhất TypeScript giữa kết quả `.lean()` và dữ liệu dùng để kiểm tra idempotency.
- VPS/Hosting/Proxy: chuẩn hóa kiểu ID, thông tin gói tùy chọn, tên trường số dư, lỗi React TypeScript.
- `src/components/marketplace/order-chat.tsx`: server trả `isMine` theo người đã xác thực, thay vì phụ thuộc vào thuộc tính suy luận của `auth.me`.

### 3. Sửa lỗi dữ liệu phát hiện trong lúc sửa TypeScript

Ba luồng `Promise.all()` đã gán ngược **mảng đơn hàng** và **số lượng đơn**:

- API Agency Hosting: `/api/agency/hosting/orders`
- API Agency VPS: `/api/agency/vps/orders`
- Quản lý đơn Proxy (`listAdminProxyOrders`)

Đã sửa tuple thành `[orders, total]` hoặc `[items, total]` đúng thứ tự truy vấn. Trước đó lỗi này có thể làm danh sách đơn gặp lỗi và trả tổng số sai.

### 4. ESLint và CI

- Bỏ tài nguyên vendor trong `public/**` khỏi ESLint; không sửa file JS minified của bên thứ ba.
- **Chưa chuyển đổi toàn bộ khoảng 2.059 lỗi `no-explicit-any` trong mã nguồn cũ thành kiểu nghiêm ngặt**. Để không chặn kiểm thử CI vì nợ kỹ thuật sẵn có, chúng được hạ từ **error** xuống **warning (vẫn được in/log)**; riêng CommonJS script `.cjs` được phép dùng `require()`.
- Có `npm run lint:strict` để kiểm tra theo tiêu chuẩn nghiêm ngặt; lệnh này **vẫn có thể thất bại vì nợ kỹ thuật**, không phải bằng chứng bản vá đã giải quyết mọi vấn đề lint.
- Thêm `.github/workflows/vnhost-v451-verify.yml`, chạy `npm ci`, `test:marketplace`, `typecheck`, `lint`, `build`, lưu log thành GitHub artifact `vnhost-v451-verification-logs` kể cả khi bước kiểm thử thất bại. Workflow không yêu cầu secrets production ở bước build.

## III. Kiểm thử thực tế trong môi trường thực hiện bản vá

| Kiểm tra | Kết quả |
| --- | --- |
| Node test Marketplace + test hồi quy V4.5.1 | **150/150 đạt** (4 ca mới) |
| Marketplace static smoke test | **Đạt** |
| TypeScript syntax scan | **982 file, 0 parse errors** |
| `npm ci --offline` | **Không chạy được:** thiếu các tarball trong npm cache (`ENOTCACHED`) |
| `npm ci` qua registry | **Không chạy được:** DNS npm registry trả `EAI_AGAIN` |
| `npm run typecheck` (toàn project) | **Chưa xác minh** do thiếu npm dependencies |
| `npm run lint` (toàn project) | **Chưa xác minh** do thiếu npm dependencies |
| `npm run build` Next.js 16.1.7 | **Chưa xác minh** do thiếu npm dependencies |
| MongoDB staging / E2E / giao dịch tiền | **Chưa kiểm thử** |

**Quan trọng:** Không được suy ra rằng 138 lỗi TypeScript đã hết chỉ từ quét cú pháp. Đã sửa trực tiếp nhiều nguyên nhân đã thể hiện trong log, nhưng **CI GitHub mới là bước xác minh cuối cùng** để biết có lỗi kiểu dữ liệu hoặc build còn sót hay phát sinh sau bản vá.

## IV. Các chức năng giữ nguyên

- Escrow **168 giờ / 7 ngày** như V4.3–V4.5.
- Chỉ hỗ trợ bằng chứng ảnh PNG/JPEG/WebP, tối đa **512 KB/ảnh**; **không có upload video mới**.
- Seller Trust, hồ sơ tranh chấp, đối soát, bảo hành, hoàn tiền đề xuất; không có auto-payout hoặc thao tác tiền thực trong bản vá.
- Không thay hệ thống Hosting/VPS/Proxy ngoài những sửa lỗi kiểu dữ liệu/gán ngược danh sách nêu trên.

## V. Cách xác minh trên GitHub

1. Đưa toàn bộ ZIP V4.5.1 vào branch kiểm thử hoặc pull request; giữ nguyên `package-lock.json`.
2. Trong **GitHub → Actions**, chạy `VNHost V4.5.1 - verify source` bằng `workflow_dispatch` (hoặc push/PR đủ file liên quan).
3. Tải artifact `vnhost-v451-verification-logs` để xem `00-install.log`, `01-test.log`, `02-typecheck.log`, `03-lint.log`, `04-build.log`, `status.txt`.
4. Chỉ khi **test, typecheck, lint và build đều exit code 0** mới xem build CI đạt. Để đưa production vẫn cần kiểm thử MongoDB staging, ví, escrow, ảnh/ClamAV và quy trình rollback.

**Không tự động deploy production; không yêu cầu đưa `MONGODB_URI` production vào build.**

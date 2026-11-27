# VNHost Marketplace V4.5.3 — Fix prerender MongoDB trong GitHub CI

## Nguồn đối chiếu

- Mã nguồn đầu vào: `VNHOST_MARKETPLACE_V452_BUILD_FIXED_SOURCE.zip` (V4.5.2).
- Log mới: `v451-clean-build-logs (2).zip` (ZIP lồng `v451-logs.zip`; tên cũ, **nội dung build mới**).
- Không kết nối database hoặc production.

## Kết quả CI từ log do người dùng gửi

| Bước | Kết quả |
| --- | --- |
| `npm run test:marketplace` | 159/159 passed, exit 0 |
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0, **2.404 warnings** |
| `npm run build` | FAIL: Next.js 16.1.7 biên dịch thành công (52 giây), lỗi prerender `/community/knowledge` do `MONGODB_URI` chưa có khi build |

Dấu vết:

```
Generating static pages using 1 worker (86/174) ...
Error occurred prerendering page "/community/knowledge"
Error: MONGODB_URI is not defined in environment variables
```

### Nguyên nhân gốc

`src/app/community/knowledge/page.tsx` chỉ render `CommunityHome`, nhưng kế thừa `src/app/community/layout.tsx`, gọi `VnhostPublicShell`. Shell này gọi `getCachedGeneralSettings()` và `getLandingStats()` **không bọc catch**, cả hai truy vấn MongoDB. Khi Next.js prerender trang tĩnh ở CI không có DB URI, trang bị crash.

Cùng `VnhostPublicShell` được sử dụng bởi năm segment: `/community`, `/marketplace`, `/shop`, `/shops`, `/u`. Ngoài ra `src/app/sitemap.ts` trực tiếp gọi `connectDB()` để lấy URL sản phẩm và bài viết và nếu được tạo tĩnh sẽ gây lỗi tương tự.

### Những thay đổi trong V4.5.3

1. Thêm `export const dynamic = "force-dynamic"` vào **năm** segment layout: `community`, `marketplace`, `shop`, `shops`, `u`.
2. Thêm `export const dynamic = "force-dynamic"` vào `src/app/sitemap.ts`: sitemap động truy vấn MongoDB lúc có request, thay vì build.
3. Thêm `tests/marketplace-runtime-db-build-v453.test.mjs`: 9 ca regression cho năm layout, trang knowledge, sitemap, bắt buộc MongoDB lúc runtime và giữ `ignoreBuildErrors: false`.
4. Đổi workflow CI từ V4.5.2 sang V4.5.3, tiếp tục thu thập toàn bộ test/typecheck/lint/build log ngay cả khi có bước lỗi.

**Không thay đổi** `src/lib/db.ts`, cơ chế kiểm tra `JWT_SECRET`, cách ký/xác minh JWT, 2FA, chính sách escrow 168 giờ, Evidence Center chỉ ảnh, quản lý tiền hay bất kỳ logic giao dịch nào.

`MONGODB_URI` vẫn **bắt buộc tại runtime** đối với đường xử lý truy vấn database. Không sử dụng URI production ở CI để chạy build và không thêm chuỗi giả vào môi trường.

## Kiểm thử thực hiện được tại đây

- `npm run test:marketplace`: **168/168 passed**, exit 0 (159 test cũ + 9 regression mới).
- Quét cú pháp theo script của dự án: **984 file TS/TSX, 0 parse errors** (không phải full typecheck).
- `npm ci --offline`: **không chạy được** vì package `zod-validation-error@4.0.2` không có trong npm cache. Vì vậy **chưa thể xác nhận trực tiếp** `npm run typecheck`, `npm run lint`, `npm run build` trên bản V4.5.3.
- `npm run typecheck` và `npm run lint` **đã đạt ở bản V4.5.2 theo log mới**; cần chạy lại trên ZIP cập nhật để nghiệm thu.

**Không được coi V4.5.3 là đã build thành công cho tới khi GitHub Actions trả exit code 0 ở bước build.** Nếu Next.js xuất hiện một route lỗi mới, sử dụng log mới để truy ra ancestor/layout truy vấn DB. Không vô hiệu hóa bảo mật JWT hoặc kiểm tra type để ép build.

## Hướng dẫn xác minh trên GitHub

1. Đưa mã nguồn trong ZIP vào nhánh kiểm thử sạch (loại workflow V4.5.2 cũ nếu bạn giải nén lên repository đang tồn tại).
2. Actions → **VNHost V4.5.3 - verify source (strict CI)** → Run workflow.
3. Kiểm tra `status.txt`: `test=0`, `typecheck=0`, `lint=0`, `build=0`.
4. Nếu lỗi, tải artifact `vnhost-v453-verification-logs` rồi gửi log cho bước xử lý tiếp theo.
5. Không đưa secret production vào GitHub để chạy riêng lệnh build.

## Giới hạn trước production

- Cần kiểm thử staging với MongoDB, JWT secret hợp lệ, quy trình khởi động server và API session.
- Kiểm tra sitemap và các trang public hiển thị dữ liệu thật sau khi chuyển render sang runtime.
- Lint còn 2.404 cảnh báo kế thừa; CI đang chấp nhận warnings nhưng không chấp nhận errors.
- Bản này chưa triển khai production, chưa chạy migration và chưa truy cập dữ liệu thật.

# VNHost Marketplace V4.5.2 — Báo cáo xử lý GitHub build & ESLint

## 1. Cơ sở phân tích

- Nguồn mã gốc: `VNHOST_MARKETPLACE_V451_JWT_SECURITY_FIXED_SOURCE.zip` (bản JWT đã sửa bảo mật).
- Log thực tế: `v451-clean-build-logs (1).zip`, bên trong `v451-logs.zip`.
- GitHub trước khi sửa: Marketplace **154/154 đạt**, TypeScript **đạt (exit 0)**, ESLint **160 errors / 2.402 warnings**, Next.js Webpack biên dịch thành công nhưng prerender `/adminPanel/proxy/config` lỗi `MONGODB_URI is not defined in environment variables`.

## 2. Sửa nguyên nhân Next.js build thất bại

- `/adminPanel/proxy/config`, `/adminPanel/vps/config` và `/adminPanel/vps/categories` đều gọi MongoDB ngay khi render Server Component. Khai báo `export const dynamic = "force-dynamic"` để các trang này chỉ lấy cấu hình khi có HTTP request ở runtime, không chạy DB trong bước prerender trên GitHub.
- Áp dụng tương tự cho metadata động của `/blogs/[slug]`, `/source-code/[slug]`, `/community/topic/[slug]`. Trang chủ và các route còn lại đã có chính sách riêng, không vô hiệu prerender toàn hệ thống.
- Không thêm MongoDB URI giả, không dùng MongoDB production để build. `connectDB()` vẫn báo lỗi nếu thiếu `MONGODB_URI` ở runtime.
- Khắc phục cảnh báo index Mongoose trùng `code` tại `src/models/proxy.model.ts`, giữ **unique index** rõ ràng.

## 3. Xử lý ESLint và quy tắc React

- Chuyển liên kết nội bộ dùng `<a>` thành `next/link` theo quy tắc Next.js; giữ liên kết ngoài sử dụng `<a>`.
- Escape dấu ngoặc kép trong JSX text; đổi các biến `let` không gán lại thành `const`.
- Bỏ đọc `Date.now()` trực tiếp trong phần render nhạy cảm; bổ sung đồng hồ React dùng `useSyncExternalStore`, snapshot SSR ổn định, chỉ cập nhật đồng hồ ở client subscription.
- Không cập nhật React state trong `useMemo`; sửa hai dialog Cloudflare sang `useEffect`.
- Không sửa trực tiếp `form.legacyId`; tạo payload immutable trước khi gửi mutation.
- Đổi các callback TanStack/tRPC có thao tác ref sang `useMutation({ ...mutationOptions(), onSuccess, onError })` để callback được sở hữu bởi React Query, không đưa callback chứa ref vào options builder được gọi trong render.
- Không gán trực tiếp `window.location.href`; dùng `window.location.assign()` (giữ ý nghĩa điều hướng tải lại trang).
- Sửa cập nhật ref handler vào effect trong `useSocketEvent`.
- **Không** tắt toàn bộ các quy tắc lint. Một số cảnh báo `any` mã cũ và cảnh báo liên quan đến effect vẫn có thể tồn tại, cần đối chiếu log CI mới.

## 4. Bảo mật và chức năng được giữ nguyên

- `JWT_SECRET` vẫn **bắt buộc tối thiểu 32 ký tự**, không có secret mặc định hay fallback để bypass; custom server kiểm tra khi khởi động, thao tác ký/xác minh vẫn fail-closed. JWT vẫn giới hạn HS256 và phân biệt token 2FA.
- Marketplace giữ escrow **7 ngày = 168 giờ**, không thêm quyết toán sớm.
- Evidence Center chỉ nhận **PNG/JPEG/WebP**, không có tính năng upload video.
- Không chạy migration, không kết nối production, không có thao tác giao dịch tiền thật.
- `.env` và mọi `.env.*` có bí mật bị loại khỏi ZIP; chỉ giữ `.env.example`.

## 5. Kết quả đã thực sự chạy ở môi trường hiện tại

- `npm run test:marketplace`: **159/159 đạt** (154 bài cũ và 5 bài hồi quy kiểm tra build/JWT/index/type policy).
- `node scripts/marketplace-parse-check.cjs`: **984 file TS/TSX, không có lỗi cú pháp**.
- `npm ci`: đã thử nhưng quá trình tải dependency không hoàn tất trong môi trường thực thi này; do vậy **chưa thể chạy lại ESLint, typecheck và Next.js build thực tế sau bản vá**.
- Log GitHub *trước bản vá* cho thấy `tsc --noEmit` thành công; **không được suy ra typecheck V4.5.2 đã đạt**.

## 6. GitHub Actions mới và điều kiện nghiệm thu

- Workflow: `.github/workflows/vnhost-v452-verify.yml` — tên hiển thị **VNHost V4.5.2 - verify source (strict CI)**.
- Chạy trên GitHub: `npm ci`, `npm run test:marketplace`, `npm run typecheck`, `npm run lint`, `npm run build`.
- Workflow vẫn trả thất bại nếu **bất kỳ** bước kiểm tra nào lỗi; tự xuất `vnhost-v452-verification-logs` với 4 log và mã thoát.
- `next.config.mjs` đã đổi `ignoreBuildErrors: false`, **không bỏ qua TypeScript khi build**.
- **Chưa được xem là build thành công hay sẵn sàng production cho tới khi GitHub Actions chạy lại và tất cả bước có exit code 0.**

## 7. Phạm vi file

- Chỉnh sửa **112** file, bổ sung **3** file, xóa/thay thế **1** file so với ZIP JWT Security Fix.
- Danh sách chi tiết: `VNHOST_MARKETPLACE_V452_CHANGED_FILES.txt`.
- Không chỉnh sửa trực tiếp trên GitHub hoặc production.

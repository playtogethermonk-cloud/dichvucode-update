# VNHost Marketplace 2.0 — Khôi phục SEO Admin gốc

## Đã giữ nguyên
- `/adminPanel/seo` và `SeoConfigClient.tsx`: form chỉnh title, description, keywords, OG Image.
- `adminSeo` tRPC router và `admin-seo.service.ts`: xác thực Admin, lưu PageSeo MongoDB, xóa cache sau khi lưu.
- `src/lib/seo-config.ts`: resolver `getPageSeo(key)` sử dụng PageSeo; tất cả key SEO dịch vụ cũ đều giữ nguyên.
- `src/app/layout.tsx`: cấu hình SEO site-level, OG, metadataBase, biểu tượng website và Organization JSON-LD từ settings gốc.
- `src/app/robots.ts`: giữ nguyên quy tắc robots của VNHost gốc.

## Đã chỉnh sửa
1. `src/app/page.tsx`: loại bỏ metadata tĩnh và khôi phục `generateMetadata()` qua `getPageSeo("home")`, có fallback từ site settings; giữ nguyên giao diện Marketplace và redirect /setup.
2. `src/lib/seo-config.ts`: đổi mô tả mặc định home theo chủ đề MMO; không đổi key `home` nên **SEO cũ đã lưu trong MongoDB không mất**. Bổ sung 4 key để Admin quản lý SEO cho chợ hàng, danh sách shop, mẫu SEO sản phẩm và mẫu SEO gian hàng.
3. `src/app/marketplace/page.tsx`, `src/app/shops/layout.tsx`: dùng SEO Admin thay metadata cố định.
4. `src/app/marketplace/product/[slug]/layout.tsx` và `src/app/shop/[slug]/layout.tsx`: sinh SEO server-side theo sản phẩm/shop đang hoạt động. Trang không tồn tại hoặc DB không xác minh được thì `noindex`.
5. `src/lib/marketplace-seo.ts`: hỗ trợ `{name}`, `{shop}`, `{category}` trong mẫu SEO; giữ title, description và hình ảnh OG/Twitter do Admin quản lý.
6. `src/app/sitemap.ts`: giữ các URL sitemap gốc, bổ sung danh sách shop hoạt động và sản phẩm công khai (giới hạn 1.000 shop, 5.000 sản phẩm mỗi lần).
7. `src/app/adminPanel/seo/SeoConfigClient.tsx`: hiển thị hướng dẫn dùng các biến trong mẫu SEO, không thay đổi cách lưu/đọc.

## Cách kiểm tra thủ công
1. Khởi động VNHost với MongoDB và dependencies đã cài, đăng nhập Admin.
2. Vào `/adminPanel/seo` → sửa trang **Trang chủ**, lưu Title/Description/Keywords/OG Image.
3. Mở `/` và xem HTML `<title>`, `<meta name="description">`, OG và Twitter tags. Nội dung phải phản ánh SEO Admin, không phải title mặc định Marketplace.
4. Trong `/adminPanel/seo` tìm nhóm **Chợ MMO**; sửa metadata cho chợ MMO, gian hàng, mẫu sản phẩm và shop.
5. Tạo sản phẩm và shop công khai, thử cấu hình `"{name} | {shop}"` rồi mở `/marketplace/product/<slug>`; các token phải được thay chính xác.
6. Mở `/sitemap.xml`, xác minh chứa trang dịch vụ cũ, `/marketplace`, `/shops` cùng shop/sản phẩm đang hoạt động. Sản phẩm bị ẩn và shop bị đình chỉ không được xuất hiện.
7. Kiểm tra `/robots.txt` không bị thay đổi trái yêu cầu.

## Kiểm thử tự động có thể chạy offline
- `node --test tests/marketplace-seo.test.mjs`
- `node scripts/marketplace-parse-check.cjs`

## Giới hạn
Chưa thể chạy `next build` hoặc kiểm tra metadata qua HTTP nếu dependencies/DB chưa được cấu hình. Trước khi triển khai production cần chạy `npm ci && npm run typecheck && npm run build` và kiểm tra thực tế với MongoDB. Không cần xóa dữ liệu SEO cũ hoặc tạo lại các bản ghi PageSeo đã có.

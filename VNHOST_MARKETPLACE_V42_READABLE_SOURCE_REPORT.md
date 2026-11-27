# VNHost Marketplace 4.2 + Community — Báo cáo làm mã nguồn dễ đọc

**Ngày:** 18/11/2026  
**Nguồn:** `vnhost_marketplace_v42_community_codefirst.zip`  
**Phạm vi:** Định dạng và chú thích code; không thêm chức năng thương mại.

## Kết quả đã làm

- **224 file TypeScript/TSX** được làm rõ bố cục: xuống dòng, thụt lề, khoảng trắng, tách các dòng khai báo/router/JSX viết dồn.
- **86 file TSX** được tách markup JSX liền nhau thành nhiều dòng; trước khi ghi, đối chiếu cây cú pháp JavaScript phát sinh từ TypeScript để giữ nguyên kết quả runtime.
- Thêm chú thích nghiệp vụ **tiếng Việt** ở checkout, quyết toán/phí sàn, hoàn tiền, rút tiền thủ công, giữ kho, xếp hạng, trang shop và bốn nhóm quyền diễn đàn.
- Tạo hai hướng dẫn tiếng Việt về kiến trúc và quy tắc viết code, liên kết ngay đầu `README.md`.
- Thêm hai công cụ định dạng có kiểm tra an toàn vào thư mục `scripts/`, kèm bốn lệnh `npm run` cho chế độ viết/kiểm tra.
- Số dòng dài hơn 160 ký tự trong **các file đã xử lý** giảm từ **2,453 còn 2,098** (giảm 355); mã tăng **+5,585 dòng** do chia bố cục và chú thích, không phải thêm logic.

Phân bổ file: `src/app` 138 file, `src/components` 37 file, `src/trpc` 21 file, `src/features` 16 file, `src/services` 10 file, `src/lib` 2 file.

## Những file trọng tâm

| Đường dẫn | Vì sao đáng xem |
|---|---|
| `src/trpc/routers/community.router.ts` | Router diễn đàn, đọc public, thao tác thành viên, Moderator và Admin |
| `src/components/community/community-client.tsx` | Component diễn đàn nhiều JSX đã được chia dòng |
| `src/features/community/models.ts` | Model dữ liệu và chú thích tiếng Việt |
| `src/features/marketplace/cart.ts` | Transaction checkout, ví/kho, ưu đãi, chống trùng |
| `src/features/marketplace/finance.ts` | Phí nền tảng, quyết toán, hoàn tiền và rút thủ công |
| `src/trpc/routers/marketplace-v4.router.ts` | Giá sỉ, thương lượng, giữ kho, đơn định kỳ |
| `src/trpc/routers/marketplace-storefront.router.ts` | Nội dung Seller tự cấu hình và API shop công khai |
| `src/features/marketplace/v4-maintenance.ts` | Worker giải phóng giữ kho và nhắc mua hàng |
| `src/features/marketplace/ranking.ts` | Điểm xếp hạng từ giao dịch có điều kiện |
| `src/app/shop/[slug]/page.tsx` | Trang shop public, thông tin/đánh giá/ưu đãi |

**Danh sách đầy đủ** các file được thay đổi và file JSX còn dài: `docs/DANH_SACH_FILE_CHUAN_HOA.md`.

## Tài liệu mới

- `docs/HUONG_DAN_DOC_CODE_VNHOST.md`: bản đồ `app → router → features → database`, giải thích nghiệp vụ và cách chạy công cụ.
- `docs/QUY_TAC_DAT_TEN_VA_COMMENT_VI.md`: quy ước đặt tên, thuật ngữ giao dịch và chú thích.
- `docs/DANH_SACH_FILE_CHUAN_HOA.md`: kiểm kê 224 file, số dòng trước/sau và các file cần refactor sau.

## Kiểm tra đã chạy

- **224/224 file nguồn chỉnh sửa được xác minh tương đương về AST hoặc JavaScript phát sinh từ TSX** so với bản 4.2.
- **973 file TypeScript/TSX** qua kiểm tra cú pháp, **0 lỗi parse**.
- `format:readable:check`: **0 file cần thay đổi** trong phạm vi áp dụng hiện tại.
- `format:jsx-readable:check`: **0 file cần thay đổi**; **1 file JSX đặc biệt** không thể tách tự động an toàn nên giữ nguyên.
- ZIP đóng gói sẽ được kiểm tra tính toàn vẹn.

Kiểm tra cú pháp/so cấu trúc **không thay thế** được `npm run typecheck`, `npm run build`, E2E, test dữ liệu hoặc kiểm thử UI trên trình duyệt. Theo quy trình của bạn, lượt này **không chạy build/debug nghiệp vụ sâu**.

## Còn chưa làm

- Nhiều trang lớn vẫn chứa biểu thức JSX dài, đặc biệt component có hàng trăm dòng. Không nên chẻ thành component con một cách máy móc khi chưa có kiểm thử UI.
- Chưa chạy Prettier trên toàn bộ repository vì môi trường xử lý không cài `node_modules`. Gói Prettier đã được khai báo trong `package.json` để chạy sau khi `npm ci`.
- Chưa chuẩn hóa toàn bộ `.mjs`, `.js`, tệp JSON sinh tự động và code dịch vụ cũ chưa cần đổi.
- Chưa đổi tên biến/hàm, export, model, route API hoặc trạng thái DB; những thay đổi này cần refactor có chủ đích.

## Cách sử dụng

```bash
npm ci
npm run format:readable:check
npm run format:readable
npm run format:jsx-readable:check
npm run format:jsx-readable
npm run format
npm run typecheck
npm run build
```

`format:readable` định dạng bảo thủ, so cây cú pháp. `format:jsx-readable` chỉ chấp nhận kết quả khi JS phát sinh từ TSX tương đương. `format` dùng Prettier sau khi có dependencies; **hãy kiểm tra diff trước khi commit**.

**Bảo mật:** ZIP tiếp tục giữ `.env` của nguồn cũ theo yêu cầu kế thừa; không phát tán công khai vì có thể chứa bí mật production.

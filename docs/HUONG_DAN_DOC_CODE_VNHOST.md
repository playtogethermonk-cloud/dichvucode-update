# Hướng dẫn đọc mã nguồn VNHost (tiếng Việt)

> Áp dụng cho bản mã nguồn **VNHost Marketplace 4.2 + Community 1.0**.
> Tài liệu này giải thích **đường đi của dữ liệu** và tên file. Nó không thay thế build, typecheck hay kiểm thử giao dịch thực tế.

## 1. Mã nguồn được chia như thế nào?

| Thư mục | Ý nghĩa | Khi nào cần mở? |
|---|---|---|
| `src/app/` | Trang web, URL, layout, một số React component | Đổi bố cục hoặc giao diện |
| `src/components/` | Component UI dùng chung | Sửa thẻ sản phẩm, navbar, sidebar, form |
| `src/components/ui/` | Bộ UI nền tảng của VNHost | Sửa component dùng chung, cần thận trọng |
| `src/trpc/routers/` | API tRPC nhận yêu cầu từ trình duyệt | Thêm quyền truy cập, validate, API cho trang |
| `src/features/marketplace/` | Quy tắc và mô hình nghiệp vụ Marketplace | Đổi giá, kho, giỏ, quyết toán, ưu đãi |
| `src/features/community/` | Mô hình và chính sách diễn đàn | Đổi trạng thái bài, giới hạn diễn đàn |
| `src/models/` | Model dữ liệu các dịch vụ VNHost cũ | Thêm/sửa dữ liệu cốt lõi |
| `src/services/` | Dịch vụ xử lý nghiệp vụ dùng chung | Thông báo, email, VPS, hosting, v.v. |
| `src/lib/` | Cấu hình và tiện ích nền tảng | Kết nối DB, quyền, mã hóa, rate limit |
| `scripts/` | Lệnh hỗ trợ kiểm tra, migration, index | Trước khi vận hành hoặc bảo trì |
| `docs/` | Giải thích các thay đổi và nghiệp vụ | Khi cần hiểu một tính năng |

**Cách đọc đề xuất:** mở `src/app/...` để biết trang; tìm hàm gọi tRPC trong component; mở router tương ứng; theo `import` tới phần `features` và model Mongoose; xem worker nếu chức năng chạy theo lịch. Tránh chỉnh trực tiếp model hoặc logic tiền khi chỉ muốn thay đổi màu sắc / UI.

## 2. Các luồng quan trọng

### A. Buyer mua hàng Marketplace

```text
Buyer: trang sản phẩm / giỏ hàng
  -> src/trpc/routers/ (router Marketplace)
  -> src/features/marketplace/cart.ts
  -> tra giá / coupon / báo giá / giữ kho và kiểm tra điều kiện
  -> MongoDB transaction: ví + kho + đơn + sổ cái
  -> thông báo và hiển thị lịch sử mua
```

- Hàm trọng tâm: `checkoutMarketCart()` trong `cart.ts`.
- **Không** thêm lệnh trừ tiền trực tiếp vào component React.
- Cần sử dụng khóa chống giao dịch trùng (idempotency) khi Buyer gửi lại yêu cầu.
- Supplier ShopClone7 API chỉ do Admin quản lý, không mở API cho Seller.

### B. Quyết toán và phí nền tảng

```text
Đơn giao xong -> chờ thời gian kiểm tra
  -> settleMarketOrder()
  -> tính phí sàn theo cài đặt hiện hành
  -> ghi sổ cái và số dư Seller
  -> xử lý chia Affiliate nếu đủ điều kiện
```

- File: `src/features/marketplace/finance.ts`.
- Công thức phí: `src/features/marketplace/policies.mjs`.
- Kiểu giao dịch: `src/features/marketplace/transaction.ts`.
- Rút tiền Seller **không tự động chuyển khoản**: Seller gửi yêu cầu, Admin kiểm tra và xác nhận thủ công.
- Phí hiện tại được đọc lúc **quyết toán**; nếu sau này cần chụp phí tại thời điểm checkout thì phải sửa nghiệp vụ có chủ đích, không lẫn trong lần làm đẹp code.

### C. Giữ kho và lịch mua

- Dữ liệu: `src/features/marketplace/v4-models.ts`.
- API Buyer/Seller: `src/trpc/routers/marketplace-v4.router.ts`.
- Worker nhắc mua, trả kho hết hạn: `src/features/marketplace/v4-maintenance.ts`.
- **Lịch mua định kỳ chỉ nhắc thanh toán**, không trừ ví tự động.
- Kho bị cách ly không được tự mở bán khi giữ hàng hết hạn.

### D. Trang shop của Seller

- UI công khai: `src/app/shop/[slug]/page.tsx`.
- API public: `src/trpc/routers/marketplace-storefront.router.ts`.
- Seller tự điền thông báo, FAQ, chính sách, giờ hỗ trợ, ảnh bìa.
- Điểm sao, doanh số, thời gian giao phải tính từ dữ liệu thật; Seller không tự nhập số liệu tin cậy.
- Không coi nội dung shop công khai là dữ liệu được phép chứa mật khẩu hoặc API key.

### E. VNHost Community / diễn đàn

```text
/community
  -> src/components/community/community-client.tsx
  -> src/trpc/routers/community.router.ts
  -> src/features/community/models.ts + policy.ts
  -> MongoDB: chủ đề, bình luận, báo cáo, quyền moderator
```

- `communityPublicRouter`: dữ liệu công khai của diễn đàn.
- `communityRouter`: thao tác thành viên, yêu cầu xác thực.
- `communityModerationRouter`: kiểm duyệt theo chuyên mục.
- `adminCommunityRouter`: cấu hình và quyền Admin.
- Không cấp quyền duyệt rút tiền / API nhà cung cấp cho Moderator.
- Không có World Cup và không tự tạo bài viết giả.

### F. Tin nhắn và ảnh

- Cần phân biệt **tin nhắn hỏi shop**, **chat theo đơn** và **thông báo**.
- Chat đơn hàng chỉ upload ảnh hợp lệ; video chia sẻ bằng liên kết Google Drive.
- Khi mở rộng, không chèn upload video vào endpoint ảnh hoặc làm lộ file nội bộ.

## 3. Quy ước viết code dễ đọc

1. Mỗi hàm chỉ nên làm **một trách nhiệm chính**; nếu dài, tách helper với tên thể hiện mục đích.
2. Tên biến/hàm theo tiếng Anh để thống nhất TypeScript, chú thích **bằng tiếng Việt** giải thích nghiệp vụ (không phải mô tả lại câu lệnh).
3. Mỗi `router` dùng Zod để kiểm tra dữ liệu đầu vào và xác thực đúng vai trò.
4. Không trộn truy vấn DB, tính giá, giao diện và thông báo trong một component quá lớn.
5. Ghi rõ **trạng thái trước/sau**, đơn vị tiền (VND/bps), điều kiện tránh trừ tiền/giao hàng trùng.
6. Không đưa mật khẩu, token, dữ liệu hàng số đã mua hoặc `.env` vào log, comment hoặc tài liệu.
7. **Chỉ format code không đồng nghĩa đã sửa lỗi TypeScript hoặc lỗi nghiệp vụ.**

### Ví dụ chú thích hữu ích

```ts
/**
 * Tính phí nền tảng khi quyết toán.
 * 500 bps = 5%; phí được trừ từ doanh thu Seller, không cộng vào giá Buyer.
 * Giá trị VND phải được xử lý dưới dạng số nguyên an toàn.
 */
```

## 4. Định dạng tự động

Sau khi đã cài dependencies bằng `npm ci`:

```bash
npm run format:readable:check  # Kiểm tra các file code còn cần định dạng
npm run format:readable        # Định dạng TS/TSX, kiểm tra cây cú pháp
npm run format:jsx-readable    # Tách JSX liền nhau, so JavaScript được phát sinh
npm run format                 # Dùng Prettier có sẵn trong package.json
```

- Lệnh `format:readable` so sánh cây cú pháp trước/sau; file không tương đương sẽ bị bỏ qua.
- `npm run format:jsx-readable` chỉ ghi khi JavaScript phát sinh từ TSX giữ nguyên cấu trúc.
- `npm run format` dùng Prettier và có thể làm thay đổi nhiều file hơn; nên kiểm tra diff trước khi commit.
- Không chạy lệnh format trên `.env`, file chứa tài nguyên bí mật hoặc dữ liệu trong MongoDB.
- Để tự kiểm tra cú pháp (không build): `node scripts/marketplace-parse-check.cjs`.

## 5. Quy trình sửa lỗi sau này

1. Lưu lại bản ZIP trước khi sửa và tạo branch Git nếu có.
2. Ghi lại URL bị lỗi, tài khoản vai trò (Buyer/Seller/Admin), thao tác và thông báo lỗi.
3. Xác định trang UI, router và hàm nghiệp vụ liên quan theo bảng phía trên.
4. Sửa **đúng module**, không nhân bản lại checkout hoặc sổ cái.
5. Chạy `npm run typecheck`, `npm run build` và thử trên môi trường staging trước khi bật tính năng tiền/kho.

**Lưu ý:** `package.json` có TypeScript và Prettier trong devDependencies. Bản ZIP này không đóng kèm `node_modules`.

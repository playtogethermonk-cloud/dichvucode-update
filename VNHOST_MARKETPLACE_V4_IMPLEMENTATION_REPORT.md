# BÁO CÁO TRIỂN KHAI VNHOST MARKETPLACE 4.0 — 8 NHÓM TÍNH NĂNG

**Trạng thái:** ĐÃ VIẾT MÃ NGUỒN VÀ ĐÓNG GÓI; CHƯA NGHIỆM THU BUILD, TYPECHECK, TEST TÍCH HỢP/PRODUCTION.

**Nguồn mã:** `vnhost_marketplace_native_ux_redesign_codefirst.zip` (bản VNHost Marketplace đã thiết kế lại theo UI gốc). Bản mới kế thừa toàn bộ các tính năng cũ, không xóa file nguồn cũ. Đây là bản **code-first** theo đúng yêu cầu chủ dự án; không tuyên bố chạy được với tiền thật khi chưa kiểm thử.

## 1. Tổng hợp phạm vi

Đã bổ sung **10 tệp mới**, chỉnh sửa **19 tệp hiện có**; không xóa tệp nguồn gốc. Các nhóm được nối tới model, tRPC, worker và trang VNHost, không chỉ là giao diện mẫu.

1. **Giá sỉ và mua số lượng lớn:** Cấu hình tối đa 10 bậc giá theo số lượng tăng dần và đơn giá giảm dần, từ 2 đến 500 đơn vị; hiển thị bảng giá từ cơ sở dữ liệu, tính giá tại checkout theo dữ liệu server. Mở rộng báo giá của Seller để có trường số lượng và tổng giá; Seller chỉ dùng sản phẩm đã đăng thật. Giới hạn từng hình thức giao: mua hàng giao ngay tối đa 50 đơn vị/dòng, giao thủ công tối đa 500 đơn vị/dòng nếu bật chính sách phù hợp, Supplier API tối đa 20 đơn vị/dòng. Toàn giỏ tối đa 500 đơn vị. Dữ liệu bản cũ mặc định không mở tính năng mới cho đến khi Admin bật.
2. **Thương lượng giá:** Buyer gửi mức giá và số lượng, Seller chấp nhận/từ chối/trả giá, Buyer chấp nhận hoặc trả giá lại. Có giới hạn số vòng, thời hạn và số phiên mở; chỉ Buyer có đề xuất được thanh toán, chỉ sau trạng thái ACCEPTED. Thanh toán dùng checkout/ ví/ sổ cái VNHost; giá có giới hạn và tính từ server, không lấy giá tự do gửi bởi client.
3. **Giữ kho tạm thời:** Buyer giữ tối đa 50 tài nguyên `INSTANT_STOCK` trong 5 phút, tối đa 2 lượt giữ đồng thời; ghi danh sách stock bằng `reservationId`, có hủy, thanh toán, hết hạn và worker giải phóng. Chỉ giữ hàng kho nội bộ, không giả lập việc giữ kho của ShopClone7. Lô hàng bị cách ly vẫn bị DISABLED khi giữ kho bị hủy hoặc hết hạn; checkout không giao hàng từ batch QUARANTINED.
4. **Lịch mua định kỳ:** Buyer lập lịch 1–365 ngày/kỳ với số lượng, tạm dừng, mở lại, hủy; worker tạo bản ghi `DUE` và thông báo, có khóa chống trùng mỗi kỳ. Mỗi kỳ Buyer chủ động xác nhận và thanh toán qua checkout. **Không tự trừ ví, không tự phát sinh mua API và không tự nhận đơn mới.**
5. **Giao dịch theo mốc:** Seller tạo đề xuất hợp đồng có 2–8 mốc giao thủ công (có Buyer cụ thể); Buyer chấp nhận hoặc từ chối. Mỗi mốc sau khi chấp nhận tạo một đơn hàng riêng qua checkout, giữ tiền và giao/đối soát qua nghiệp vụ Marketplace cũ; không thanh toán tự động mốc kế tiếp. Các mốc đã có orderId không thể dùng tạo đơn thứ hai. Đây là mô hình hợp đồng theo mốc liên kết đơn con, không có ví phụ.
6. **Kho theo lô và kiểm tra chất lượng:** Seller import tối đa 100 tài nguyên/lô qua API, lưu nhãn lô, tài nguyên mã hóa, hash trùng, đếm hàng nhập/trùng; xem danh sách lô và truy vết tối đa 200 stock/ lượt. Có cách ly và khôi phục tài nguyên chưa giao; lưu nhật ký. Kiểm tra chất lượng hiện là kiểm tra cấu trúc và hash, **không chứng minh tài khoản bên thứ ba còn dùng được hay có nguồn gốc hợp pháp**. Import theo lô là đường nhập riêng, không thay thế import CSV/XLSX trước đó.
7. **Tự động hóa Seller:** Seller tạo quy tắc điều chỉnh giá dựa trên ngưỡng tồn kho: `SUGGEST` tạo thông báo hoặc `AUTO` áp dụng khi Seller chủ động bật; có giá sàn/trần, giới hạn tần suất và ghi lịch sử thao tác. Không can thiệp thời gian sale đang có. Chủ gian hàng có thể khai báo giá vốn theo sản phẩm; tổng hợp doanh thu, phí sàn, tiền về Seller và lợi nhuận ước tính từ các bản quyết toán thực tế, snapshot giá vốn lúc mua. Nếu thiếu giá vốn thì không bịa con số lợi nhuận. **Chỉ chủ gian hàng được xem/sửa giá vốn và lợi nhuận**, nhân viên không có quyền tài chính.
8. **Quản trị chất lượng nâng cao:** Admin lưu chính sách theo danh mục (bật/tắt, giá sỉ, thương lượng, giao mốc, giới hạn số lượng, bảo hành và thời gian giao, ngưỡng cảnh báo kho và quá hạn), có cảnh báo tồn kho thấp/đơn quá hạn, đánh dấu đã kiểm tra, nhật ký thao tác. Cảnh báo dựa trên dữ liệu thật, không tự xử phạt, khóa shop hay trừ tiền. Seller vẫn được tự đăng sản phẩm hợp lệ sau khi được duyệt tài khoản; không bổ sung duyệt từng sản phẩm.

## 2. Tích hợp checkout và quyền

- Dùng **duy nhất** `checkoutMarketCart` trong `src/features/marketplace/cart.ts` để xử lý đơn, số dư ví, giữ tiền, kho và nhật ký giao dịch bằng MongoDB transaction. Không tạo ví hay sổ cái mới.
- Checkout nhận thêm các mã nghiệp vụ `negotiationId`, `reservationId`, `recurringRunId`, `milestoneContractId`, `milestoneId`; kiểm tra quyền Buyer, trạng thái, hết hạn, số lượng, sản phẩm, Seller và đối tượng tương ứng **trong transaction**.
- Các ưu đãi đặc biệt không được cộng dồn trái quy tắc (thương lượng, báo giá, voucher, Flash Sale, combo, mốc). Giá được tính lại từ dữ liệu server; khóa idempotency gắn giỏ và mã ưu đãi để tránh một khóa giao dịch được dùng lại cho giỏ khác.
- Cơ chế thanh toán mốc tạo đơn con thông thường, không tự động xuất tiền hoặc xử lý chi trả ngân hàng.
- Hạn mức mua qua API Official được giữ riêng; **Seller không được dùng Supplier API ShopClone7**.
- Các hành động về sản phẩm chỉ cho Seller đã có gian hàng hợp lệ hoặc nhân viên được cấp đúng quyền; dữ liệu chi phí/lợi nhuận chỉ dành cho chủ gian hàng. Admin truy cập chính sách qua `adminProcedure`.
- Worker chỉ nhắc việc, giải phóng giữ hàng, xử lý quy tắc giá Seller đồng ý và sinh cảnh báo. Không tự trừ tiền Buyer, không tự duyệt rút tiền Seller, không tự xử phạt.

## 3. Giao diện và đường dẫn

Tất cả trang mới dùng **Card, Button, theme, typography và layout VNHost hiện tại**, không có header/footer/sidebar hoặc bảng màu Marketplace thứ hai. Không chèn dữ liệu sản phẩm/đơn/thống kê demo.

- `/marketplace/product/[slug]` — hiển thị bảng giá sỉ, đề xuất giá, giữ hàng 5 phút, lập lịch nhắc mua trong nội dung chi tiết sản phẩm (nếu Admin bật tính năng).
- `/customer/marketplace/v4` — danh sách thương lượng, kỳ mua định kỳ chờ thanh toán, giữ kho, hợp đồng và mốc có thể thanh toán.
- `/customer/marketplace` — liên kết tới các công cụ mua sắm mở rộng.
- `/seller/advanced` — quản lý giá sỉ, đề xuất thương lượng, nhập/truy vết/cách ly lô, hợp đồng mốc, quy tắc giá, giá vốn và báo cáo lợi nhuận.
- `/seller/requests` — báo giá cho yêu cầu mua số lượng lớn, số lượng và tổng tiền theo báo giá.
- `/adminPanel/marketplace/quality` — cấu hình chính sách danh mục, quản lý cảnh báo, nhật ký thao tác.
- `/adminPanel/marketplace/features` — tám công tắc mới trong khu vực quản trị có sẵn.
- Sidebar Buyer vẫn giữ đúng thứ tự **Mua tài nguyên → Khám phá gian hàng → Lịch sử mua**, không thêm menu Người bán.
- Seller Center/Admin Marketplace tiếp tục dùng menu nhóm nghề nghiệp đã được thiết kế lại trong bản trước.

## 4. Công tắc mặc định TẮT

Đã thêm các cờ MongoDB trong `MarketFeatureSettings` và `EXTRA_DEFAULTS`, tất cả đều mặc định `false`:

`wholesale`, `negotiations`, `stockReservations`, `recurringPurchases`, `milestoneContracts`, `stockBatches`, `sellerAutomation`, `qualityPolicies`.

Admin có thể bật từng nhóm trong `/adminPanel/marketplace/features`. Các tác vụ giải phóng giữ hàng cũ tiếp tục chạy ngay cả khi Admin tắt nhận giữ hàng mới.

## 5. Các file chính thêm mới

- `src/features/marketplace/v4-models.ts`
- `src/features/marketplace/v4-policy.mjs`
- `src/features/marketplace/v4-guards.ts`
- `src/features/marketplace/v4-maintenance.ts`
- `src/trpc/routers/marketplace-v4.router.ts`
- `src/components/marketplace/v4-product-actions.tsx`
- `src/app/seller/advanced/page.tsx`
- `src/app/customer/marketplace/v4/page.tsx`
- `src/app/adminPanel/marketplace/quality/page.tsx`
- `tests/marketplace-v4-policy.test.mjs`

Các file đã sửa gồm `src/features/marketplace/cart.ts`, `models.ts`, `extension-models.ts`, `extension-guards.ts`; các router Marketplace/cart/Seller/extensions, cấu hình tRPC; worker nội bộ; script tạo index; các trang chi tiết sản phẩm, giỏ hàng, Seller, Buyer, Admin và điều hướng.

## 6. Phần **chưa làm đầy đủ** hoặc chưa nghiệm thu

- **Chưa build Next.js, chưa chạy typecheck, chưa chạy test nghiệp vụ/tích hợp hoặc E2E** theo yêu cầu code-first của chủ dự án. Chỉ quét cú pháp nhẹ bằng parser TypeScript: **934 tệp nguồn, không có lỗi cú pháp**. Điều này KHÔNG chứng minh mã đã biên dịch hoặc chạy đúng.
- Chưa thử giao dịch thực trên MongoDB replica set, chưa thử nhiều Buyer giữ hàng cuối cùng cùng lúc, chưa kiểm tra lỗi mạng giữa commit, chưa kiểm tra migration/index thực tế.
- Giá sỉ cho Supplier API Official không được bật tự động; việc giữ tồn kho nguồn bên ngoài không được hỗ trợ. Đơn giao ngay vẫn giới hạn 50 đơn vị/dòng; muốn xử lý 10.000 tài nguyên trong một lần cần thiết kế thêm lô thanh toán/tài nguyên phù hợp.
- Mua định kỳ là **nhắc và thanh toán thủ công mỗi kỳ**, không phải subscription tự động trừ tiền.
- Hợp đồng theo mốc hiện gắn **mỗi mốc với đơn giao thủ công đơn vị 1**, chưa có trình soạn hợp đồng pháp lý, chữ ký điện tử, hoặc giải ngân tự động.
- Kiểm tra chất lượng kho chưa có bộ xác minh thời gian thực cho mọi loại tài nguyên bên thứ ba; chưa có hệ thống phát hiện hình ảnh trùng hoặc AI phân loại nội dung.
- Quy tắc giá mới có ngưỡng tồn kho, chưa có công cụ tự động điều chỉnh theo đối thủ ngoài hệ thống.
- Báo cáo lợi nhuận dựa trên **giá vốn Seller khai báo** và các bản quyết toán, chưa kết hợp đầy đủ chi phí quảng cáo, thuế, chi phí vận hành hay công nợ vào giá vốn.
- Chính sách danh mục mới hỗ trợ dữ liệu do Admin nhập; chưa có giao diện chọn danh mục động tìm kiếm hoặc máy lập quy tắc đa bước kiểu workflow builder.
- Những tính năng quảng cáo, Premium, chat hình ảnh/Drive và các nghiệp vụ Marketplace đã có trước vẫn kế thừa từ ZIP cũ; đợt này không thay đổi thiết kế chuyển tiền ngân hàng.

## 7. Ràng buộc sản phẩm đã giữ nguyên

1. Rút tiền Seller **chỉ do Admin kiểm tra, duyệt và xác nhận chuyển khoản thủ công**; không tự duyệt, không tự chuyển tiền.
2. Chat chỉ đính kèm **ảnh** (theo cơ chế ClamAV của bản cũ); video gửi liên kết **Google Drive**, không upload video lên VNHost.
3. Chỉ Admin thêm và dùng API ShopClone7; Seller không có bất kỳ quyền truy cập API nhà cung cấp.
4. Giữ 100% UI VNHost (header, navbar, sidebar, footer, theme, dark mode), SEO do Admin quản lý, menu dịch vụ gốc và thứ tự MMO đã thống nhất.
5. Không có dữ liệu giả; mọi thống kê hiển thị từ dữ liệu thật hoặc trạng thái rỗng.
6. Admin duyệt hồ sơ Seller trước khi bán; sau đó Seller tự đăng sản phẩm, áp dụng điều kiện kiểm tra sau đăng.

## 8. Các bước chủ dự án tự build/kiểm thử khi sẵn sàng

Dùng **staging**, sao lưu MongoDB trước khi tạo index và bật tính năng:

```bash
npm ci
npm run typecheck
npm run build
npm run db:preflight:marketplace
npx tsx scripts/marketplace-create-indexes.ts
npm start
```

Cần kiểm tra checkout từng phương thức giao, phân quyền Buyer/Seller/Admin, sử dụng giá sỉ nhiều bậc, đơn thương lượng hết hạn, hai Buyer tranh hàng cuối, lô bị cách ly trong lúc giữ kho, lịch mua tới kỳ, hai lần thanh toán một mốc, nhật ký nhân viên, worker lặp và rollback sổ cái. **Để các công tắc V4 tắt cho tới khi các kịch bản phù hợp đã được kiểm chứng**. Nếu build gặp lỗi, gửi log để sửa tiếp theo quy trình đã thống nhất.

> **Bảo mật:** ZIP kế thừa `.env` production hiện có từ mã nguồn VNHost trước đó, có thể chứa khóa và mật khẩu. Không công khai ZIP, và cân nhắc luân chuyển secrets nếu đã chia sẻ ngoài nhóm quản trị.

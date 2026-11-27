# VNHost Marketplace 2.0 — Hướng dẫn Build và nghiệm thu Phase 3–6

**Ngày cập nhật:** 17/11/2026  
**Mã nguồn:** bản tiếp nối `vnhost_marketplace_phase2.zip`.  
**Trạng thái:** Code + offline regression test đã cải tiến. **KHÔNG tự nhận là build thành công hoặc đã test API/MongoDB thật.**

## A. Các thay đổi kỹ thuật đã thực hiện

1. Gộp **mua ngay một sản phẩm** vào cùng transaction MongoDB với giỏ nhiều gian hàng (`checkoutMarketCart`); không còn luồng cũ tạo đơn rồi giữ tiền rồi giao kho bằng các bước lẻ. Giữ tương thích đơn Phase 1 đã tạo.
2. Mã idempotency của giỏ được gắn fingerprint nội dung; nếu dùng cùng key cho giỏ đã đổi sản phẩm/số lượng sẽ trả `CONFLICT` thay vì coi là đặt hàng thành công.
3. Duyệt hồ sơ Seller và tạo gian hàng trong **một transaction**, tránh hồ sơ đã APPROVED nhưng không có shop vì crash.
4. Gian hàng API chính thức: dùng `MARKETPLACE_OFFICIAL_OWNER_ID` chỉ định tài khoản Admin vận hành riêng; không tự gán gian hàng chính thức cho Admin bất kỳ. Worker kiểm tra lại shop, chủ sở hữu và quyền Admin trước khi liên hệ nhà cung cấp.
5. Đối soát đơn API: xác minh **KHÔNG mua** chuyển trạng thái attempt, đơn và trả lại tiền giữ trong **một transaction**. Nhánh xác minh **ĐÃ mua** ghi bằng chứng trước khi giao, không gửi lại POST API. Có thời gian, Admin và ghi chú đối soát.
6. Quy tắc tính hoa hồng, thời hạn quyết toán, fingerprint giỏ và phân quyền API tách thành hàm thuần để chạy unit test offline.
7. Bổ sung rà soát URL/IP nhà cung cấp trước request, chặn local/private/link-local; khi deploy vẫn **phải có outbound firewall** để phòng DNS rebinding.
8. Giữ nguyên menu cha–con và URL lịch sử dịch vụ cũ; thêm liên kết tài chính vào sidebar Seller; giao diện mua ngay giới hạn số lượng phù hợp với transaction (20 mỗi sản phẩm).
9. Có scripts để chạy unit test, scan parse TypeScript, kiểm thử MongoDB replica set ở **test DB** và build Next.js trên máy có npm.

## B. Cài đặt & Build (máy Linux/macOS/WSL có mạng)

**Yêu cầu:** Node.js >=20.9 (khuyến nghị Node 22 LTS), npm 10+, truy cập `registry.npmjs.org`, RAM phù hợp Next.js, file cấu hình `.env.local` chính xác. Không đẩy `.env.local` lên repository.

```bash
# 1. Giải nén bản mới. Chạy tại thư mục có package.json
cp .env.example .env.local
# Chỉnh DATABASE/MONGODB_URI và các biến môi trường theo server STAGING; không dùng tiền thật.

# 2. Cài dependencies, unit tests, typecheck và BUILD thật
bash scripts/marketplace-build-local.sh

# Nếu đã cài npm ci: SKIP_INSTALL=1 bash scripts/marketplace-build-local.sh

# 3. Chạy thử website
npm run dev
# production artifact nếu build đã thành công:
# npm run start (kiểm tra yêu cầu server.ts và các dịch vụ socket của VNHost)
```

Trong thư mục có các scripts:

```bash
npm run test:marketplace             # Chạy offline, chưa cần DB
node scripts/marketplace-parse-check.cjs
npm run typecheck                    # Cần npm dependencies
npm run build                        # Next.js Webpack, cần npm dependencies
```

Nếu build báo lỗi, gửi **log đầy đủ của `npm run typecheck` + `npm run build`**, cùng phiên bản Node/npm, không gửi `.env`/API Key.

**Lưu ý:** Không xuất được `.next` ở môi trường tạo bản này do npm registry DNS không truy cập được (`EAI_AGAIN`), npm cache cũng thiếu gói `zod-validation-error`. `tsc --noEmit` khi không có dependencies báo hàng nghìn lỗi `Cannot find module`, vì vậy không thể dùng kết quả này để kết luận code typecheck thành công.

## C. MongoDB test replica set

Cần MongoDB replica set (có thể một node trong môi trường staging); standalone **không được hỗ trợ** bởi checkout/finance.

Tạo database riêng tên ví dụ `vnhost_staging`, trỏ `MONGODB_URI` sang **staging**. Kiểm tra trước khi chạy các hành động marketplace:

```bash
export MARKETPLACE_PREFLIGHT_TEST_DB=I_UNDERSTAND_THIS_IS_TEST_DB
# Đảm bảo process đã được cung cấp MONGODB_URI của STAGING
npm run db:preflight:marketplace
```

Lệnh chỉ tạo/xóa một tài liệu probe trong DB test qua transaction. Nó **từ chối** chạy nếu tên database không có `test`, `staging` hoặc `dev`.

Sau khi DB test hoạt động và đã kiểm tra backup, thực hiện:

```bash
npx tsx scripts/marketplace-create-indexes.ts
```

Không tự chạy thao tác tạo index trên database thật khi chưa kiểm tra dữ liệu trùng.

## D. Các biến môi trường mới cần chú ý

```bash
MARKETPLACE_STOCK_HASH_SECRET=<random-secret>
ENCRYPTION_KEY=<secret theo chuẩn mã hóa hiện tại của VNHost>
MARKETPLACE_WORKER_TOKEN=<random-secret-tối-thiểu-32-ký-tự>
MARKETPLACE_API_ALLOWED_HOSTS=api-nhacungcap.example
MARKETPLACE_ENABLE_LIVE_API_PURCHASES=false
MARKETPLACE_OFFICIAL_OWNER_ID=<ObjectId-User-Admin-dành-riêng-cho-gian-hàng-VNHost>
```

Không tạo gian hàng Seller cho tài khoản vận hành chính thức. Không bật live purchase cho tới khi test hợp lệ với nhà cung cấp; thông tin nhận hàng không được log plaintext.

## E. Bộ nghiệm thu người dùng thực hiện thực tế

| # | Thử nghiệm staging | Kết quả phải đạt |
|---|---|---|
| 1 | User gửi hồ sơ Seller; Admin duyệt | Chính xác một shop ACTIVE, không có trường hợp hồ sơ APPROVED nhưng không có shop |
| 2 | User chưa duyệt gọi mutation tạo sản phẩm | Backend từ chối FORBIDDEN |
| 3 | Seller đăng sản phẩm | Không phải chờ Admin duyệt sản phẩm; loại API không thể chọn |
| 4 | Seller cố gọi tRPC Admin API trực tiếp | Bị từ chối (không chỉ ẩn menu) |
| 5 | Hai người mua cùng 1 key cuối kho | Đúng một khách nhận hàng; khách còn lại không bị trừ tiền |
| 6 | Mua 2 sản phẩm từ 2 Seller trong 1 cart | Hai đơn con, thanh toán atomically |
| 7 | Một sản phẩm trong cart hết hàng | Không đơn nào giao, không trừ hay giữ tiền |
| 8 | Dùng lại cùng idempotencyKey với giỏ khác | CONFLICT, không thu tiền thêm |
| 9 | Seller giao manual đủ hàng trước hạn | Buyer thấy đúng số tài nguyên; chỉ buyer được xem |
| 10 | Seller không giao quá hạn | Hủy và giải phóng tiền giữ; không tăng số dư Seller |
| 11 | Buyer mở dispute trong hạn | Không tự quyết toán cho Seller |
| 12 | Admin xử lý dispute REFUND/RELEASE | Không thể xử lý trùng hoặc tạo số dư âm |
| 13 | Đơn hoàn tất sau reviewHours | Phí sàn, net Seller và journal cộng đúng |
| 14 | Hai request rút cùng lúc | Không rút quá available; không tạo trùng payout |
| 15 | Admin PROCESS -> PAID nhập reference | Không tự chuyển khoản; chỉ ghi PAID sau đối soát ngân hàng |
| 16 | Worker chạy lặp/đồng thời | Không giao kho hoặc quyết toán hai lần |
| 17 | API trả SUCCESS đầy đủ | Giao đúng số lượng, đúng người, tính tiền đúng |
| 18 | API timeout trước/sau gửi POST | Không tự POST lại; đơn chuyển RECONCILING |
| 19 | Admin xác minh NOT_PURCHASED | Attempt + order + ví hoàn giữ trong transaction |
| 20 | Admin xác minh CONFIRMED | Cung cấp chính xác tài nguyên, không mua lại |
| 21 | DNS API về 127.0.0.1/169.254.x.x | Backend từ chối; outbound firewall chặn egress private |
| 22 | Test 320,375,390,768,1024,1440,1920 px | Không tràn ngang, menu cha-con mở được, form/nút điều khiển dùng được |
| 23 | Test lại Hosting, VPS, Proxy, Domain, Cronjob, Mã nguồn, Logo, Website | Các đường dẫn cũ và luồng cấp phát/lịch sử mua không bị phá vỡ |

**Không được tự đánh dấu các dòng trên PASS khi chưa có kết quả thử thật.**

## F. Kịch bản kiểm tra worker

Cấu hình cron nội bộ (không gửi token qua frontend):

```bash
curl -X POST 'https://YOUR-STAGING-DOMAIN/api/internal/marketplace/process' \
  -H 'Authorization: Bearer YOUR_PRIVATE_MARKETPLACE_WORKER_TOKEN'
```

Chạy trên staging, xác minh callback chỉ được phép từ môi trường tin cậy. Không gắn worker này vào trang cronjob public.

## G. Các điểm giới hạn vẫn còn

- Chưa kiểm thử build/TypeScript đầy đủ do môi trường thiếu npm dependencies; chưa test MongoDB, provider, ngân hàng hoặc trình duyệt thực.
- Không có `npm run build` artifact `.next` kèm ZIP. **Đây là mã nguồn để chạy build tại máy có mạng**, không phải gói binary đã xác thực.
- ShopClone7 không công bố idempotency key cho mua qua API; các trạng thái SENDING/UNKNOWN cần Admin đối soát. Bật live cờ false mặc định.
- Chưa có chuyển khoản tự động, hoàn tiền từng phần hoặc giao từng phần (ngoài phạm vi MVP đã thống nhất).
- Mức đảm bảo chống DNS rebinding phụ thuộc cấu hình firewall egress của server, không chỉ kiểm tra DNS ứng dụng.
- Chưa có load test 1.000 Seller hay đánh giá bảo mật độc lập; phải chạy riêng trước production.

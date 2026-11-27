# VNHost Marketplace — Báo cáo cập nhật rút tiền thủ công, chat ảnh + Google Drive và hoàn tiền sau quyết toán

**Ngày:** 17/11/2026  
**Mã nguồn đầu vào:** `vnhost_marketplace_completion_remaining_features.zip`  
**Mã nguồn xuất:** `vnhost_marketplace_manual_withdraw_image_drive_finance_update.zip`

## 1. Yêu cầu từ người quản trị

- Seller **chỉ gửi yêu cầu rút tiền**; **Admin bắt buộc tự xét duyệt và chuyển khoản ngân hàng thủ công**. Không có tự duyệt rút tiền, không có worker chuyển khoản tự động, không gọi API chuyển tiền ngân hàng.
- Chat theo đơn chỉ được upload **ảnh** PNG/JPEG/WebP; không nhận/không phát video trực tiếp. Nếu cần gửi video, người dùng tải video lên **Google Drive** trước, điều chỉnh quyền xem, rồi gửi liên kết tệp Drive trong chat.
- Tiếp tục hoàn thiện các khoảng trống: an toàn ảnh chat; hoàn tiền sau khi đơn Seller đã được quyết toán; quản lý công nợ và đối soát, không tạo tiền ảo cho Buyer.

## 2. Chức năng đã bổ sung/sửa trong mã nguồn

### 2.1. Rút tiền Seller 100% thủ công do Admin kiểm soát

Luồng: Seller tạo yêu cầu → số dư khả dụng được chuyển sang số dư giữ để rút → Admin chọn **Bắt đầu xử lý** → Admin tự chuyển khoản tại ngân hàng → Admin xác nhận **Đã chuyển khoản** với mã tham chiếu ngân hàng và ghi chú đối soát. Admin có thể **từ chối** trước khi bắt đầu chuyển tiền. Các yêu cầu lớn (mặc định từ 10 triệu đồng) phải có **hai Admin khác nhau** thực hiện bước xử lý và xác nhận chuyển khoản. Ngưỡng điều chỉnh được trong cấu hình tài chính.

- `requestWithdrawal` là quyền Seller tạo yêu cầu, **không thể tự đánh dấu PAID**.
- `decideWithdrawal` là `adminProcedure`; `PAID` chỉ hợp lệ nếu trạng thái trước là `PROCESSING`, có mã tham chiếu và ghi chú đủ dài.
- Worker Marketplace không có hàm duyệt/chuyển tiền ngân hàng.
- Nếu gian hàng còn công nợ hoàn tiền sau quyết toán, Seller không thể tạo yêu cầu rút mới và Admin không thể bắt đầu xử lý rút đang chờ; Admin có thể từ chối yêu cầu chưa xử lý để ưu tiên trích phần đang giữ bù công nợ.

**Lưu ý:** Mã `bankReference` chỉ là bằng chứng đối soát Admin nhập sau khi thực sự chuyển tiền, không chứng minh khoản chuyển đã đến tài khoản khi chưa đối chiếu ngân hàng.

### 2.2. Chat chỉ nhận ảnh

- MIME chấp nhận: `image/png`, `image/jpeg`, `image/webp`.
- Giới hạn kích thước **512 KiB/ảnh**; kiểm tra chữ ký nhị phân, kiểm tra nội dung base64 và tên tệp.
- Không nhận MP4/WebM tại frontend, tRPC mutation hoặc MongoDB schema; endpoint đọc tệp cũ cũng không phát/trả video.
- Ảnh được mã hóa khi lưu và kiểm tra quyền theo đơn hàng khi tải xem. Socket.IO chỉ gửi tín hiệu thay đổi theo mã đơn, không phát ảnh hay dữ liệu bí mật trực tiếp.
- Có công tắc Admin **Đính kèm ảnh** và **mặc định tắt**, để chỉ bật sau khi triển khai quét mã độc.

### 2.3. Quét mã độc ảnh bằng ClamAV trước khi lưu

File mới `src/features/marketplace/attachment-antivirus.mjs` dùng giao thức `clamd` INSTREAM, TCP mặc định `127.0.0.1:3310`. Mọi ảnh được kiểm tra **trước khi lưu MongoDB**. Khi scanner trả mã độc, kết quả không rõ, mất kết nối hoặc timeout, backend từ chối upload (**fail closed**).

`.env` và `.env.example` đã thêm:

```env
MARKETPLACE_CLAMAV_HOST=127.0.0.1
MARKETPLACE_CLAMAV_PORT=3310
```

**Bắt buộc để bật ảnh:** cài, cập nhật signatures và chạy `clamd` với quyền/mạng an toàn trên server, sau đó kiểm tra đường kết nối worker Next.js → `clamd`. Máy quét là một lớp bảo vệ, không thay thế kiểm thử bảo mật, chống nội dung vi phạm hay chính sách lưu trữ. Nếu chưa có `clamd`, **giữ công tắc đính kèm ảnh tắt**; chat chữ và link Drive vẫn hoạt động khi Admin bật chat.

### 2.4. Gửi video bằng URL Google Drive

Mutation `sendDriveVideoLink` chỉ nhận **HTTPS `drive.google.com` với đường dẫn file** (`/file/d/<ID>/view` hoặc `/open?id=<ID>`). API chuẩn hóa về URL `/file/d/<ID>/view`; chặn domain giả mạo, credential, port bất thường, tham số redirect và protocol không phải HTTPS. Link được lưu là tin nhắn gắn với đơn và chỉ người có quyền mới xem được trong chat. Khi người nhận bấm liên kết sẽ **mở trên Google Drive**, không iframe/phát video tại VNHost.

Người gửi tự tải video lên Drive và **tự cấu hình quyền truy cập**. VNHost không lưu video, không kiểm tra hay kiểm soát nội dung lưu ở Google Drive. Nên tránh chia sẻ thông tin nhạy cảm và không đặt quyền công khai không cần thiết.

### 2.5. Hoàn tiền sau quyết toán Seller — có công nợ và thu hồi trước, không cộng ví vô nguồn

- Admin có chức năng mở hồ sơ đòi hoàn tiền cho **đơn Seller hoàn tất, đã quyết toán, chưa hoàn tiền**, tối đa **5 triệu đồng/lần**, một hồ sơ duy nhất trên mỗi đơn.
- Hệ thống tách khoản hoàn theo tỷ lệ **net Seller đã nhận** và **phí sàn VNHost** tại quyết toán. Trước tiên thu phần Seller từ số dư khả dụng; nếu thiếu, ghi công nợ của gian hàng.
- Từ các lần quyết toán đơn Seller tiếp theo, hoặc từ yêu cầu rút còn `REQUESTED` bị Admin từ chối, hệ thống trích bù công nợ trước khi cộng số dư rút khả dụng.
- **Chỉ sau khi thu đủ phần Seller**, transaction mới ghi có **toàn bộ tiền hoàn** vào ví Buyer, ghi sổ cái phần Seller đã thu + phí sàn VNHost hoàn trả, cập nhật đơn `refundedAmount` và trạng thái hồ sơ `REFUNDED`.
- Nếu chưa đủ, hồ sơ giữ trạng thái `PENDING_RECOVERY`, UI Buyer nói rõ *chưa được ghi có ví*.
- Admin có thể **hủy hồ sơ PENDING** lập sai, hoàn tiền đã giữ về số dư Seller và xóa công nợ còn lại **trong một transaction**. Hồ sơ đã ghi có Buyer không thể hủy bằng thao tác này.
- CAS trên đơn hàng, unique index theo `orderId`, khóa transaction MongoDB hạn chế mở hồ sơ kép/trừ tiền lặp. Các bút toán được ghi vào `MarketJournal` với `eventKey` riêng.
- Mọi thao tác mở/hủy hồ sơ đều qua `adminProcedure` và rate limit. Các tác vụ xử lý công nợ đơn cũ phải tiếp tục ngay cả khi Admin tắt chức năng mở hồ sơ mới.

**Giới hạn bắt buộc:** Chức năng thu hồi sau quyết toán **mặc định tắt** (`postSettlementRecovery: false`). Mã nguồn chỉ được đánh giá qua bài test unit/static, **chưa kiểm thử giao dịch MongoDB replica set thật và đối soát sổ cái**; tuyệt đối không mở cho khách đang giao dịch thật trước khi kiểm thử các race condition, các lần thanh toán/rút tiền đồng thời và rollback. Nếu Seller không còn dòng tiền thì Buyer chưa được hoàn, hồ sơ đòi thu có thể tồn tại lâu; cần có quy trình khiếu nại/chính sách tài chính bên ngoài.

### 2.6. UI Admin, Seller, Buyer

- Admin `/adminPanel/marketplace/finance`: quản lý lệnh rút thủ công, xem hồ sơ hậu quyết toán, mở đối soát và hủy hồ sơ đang chờ, phân biệt trạng thái `PENDING_RECOVERY`/`REFUNDED`/`CANCELLED`.
- Admin `/adminPanel/marketplace/features`: công tắc đính kèm **ảnh** và hoàn tiền hậu quyết toán (cả hai mặc định tắt).
- Seller `/seller/finance`: hiển thị số dư, các khoản đang giữ, **công nợ hoàn tiền**, lịch sử đối soát và rút tiền; yêu cầu rút phải chờ Admin chuyển tiền thủ công.
- Buyer `/customer/orders/[id]`: xem hồ sơ hoàn tiền của chính đơn mua, biết rõ đã ghi có hoặc còn chờ thu hồi.
- Chat đơn: ô upload chỉ ảnh; ô gửi link Drive riêng; kiểm tra URL lần nữa khi hiển thị.
- Giữ giao diện/theme/layout VNHost hiện có, không tạo header/navbar/footer Marketplace riêng, giữ menu **Mua tài nguyên → Khám phá gian hàng → Lịch sử mua** và quyền Seller/API đã chốt từ trước.

## 3. File quan trọng thay đổi

**Mới:**

- `src/features/marketplace/attachment-antivirus.mjs`
- `src/features/marketplace/drive-video-policy.mjs`
- `src/features/marketplace/post-settlement-policy.mjs`
- `src/features/marketplace/post-settlement-recovery.ts`
- `src/features/marketplace/recovery-models.ts`
- `src/features/marketplace/transaction.ts`
- `tests/marketplace-image-scan.test.mjs`
- `tests/marketplace-manual-withdraw-image-drive-recovery.test.mjs`

**Chỉnh:** `attachment-policy.mjs`, `extension-models.ts`, `extension-guards.ts`, `finance-models.ts`, `finance.ts`, `models.ts`, `marketplace-extensions.router.ts`, `marketplace-finance.router.ts`, `marketplace.router.ts`, `order-chat.tsx`, Seller/Admin finance, Buyer order detail, Admin features, migration index và static smoke test.

## 4. Kiểm thử thực tế đã chạy trong môi trường này

- `npm run test:marketplace` → **93/93 bài test đạt**, static smoke PASS.
- TypeScript/TSX syntax parser → **907 file**, không phát hiện lỗi cú pháp.
- `npm run build` → **chưa thành công** vì máy hiện tại không có Next.js (`sh: next: not found`).
- `npm run typecheck` → **không hoàn tất hợp lệ** vì thiếu `node_modules`/kiểu dữ liệu từ React, Next.js, Mongoose, Zod, tRPC. Không thể coi typecheck đã đạt.
- **Chưa** chạy các lệnh checkout/hoàn tiền/rút trên MongoDB replica set thật, chưa có ngân hàng/test webhook, chưa kiểm thử upload ảnh trên `clamd` vận hành ngoài production. Bài test ClamAV hiện dùng mock socket local và kiểm tra cơ chế fail-closed.

## 5. Các bước nghiệm thu trên staging

1. Backup database, secrets và ZIP hiện tại; dùng staging cách ly trước.
2. Cài dependencies đúng lockfile, chạy `npm ci`, `npm run test:marketplace`, `npm run typecheck`, `npm run build`.
3. Bật MongoDB replica set và transaction support; chạy `npm run db:preflight:marketplace` và `npx tsx scripts/marketplace-create-indexes.ts`.
4. Kiểm thử Seller yêu cầu rút nhưng **không thể PAID**, Admin xử lý, Admin tự chuyển thử trong sandbox ngân hàng/mô phỏng đối soát, Admin xác nhận; kiểm thử rút lớn cần hai Admin.
5. Bật thử ClamAV trên staging, bật chat ảnh trong Admin; kiểm tra PNG/JPEG/WebP hợp lệ, file độc hại, scanner bị tắt, upload lặp; **video bị từ chối ở mọi lớp**.
6. Dùng liên kết Drive thật với quyền chia sẻ phù hợp, kiểm tra link giả mạo và link không thể truy cập.
7. Kiểm thử nhiều tình huống hoàn tiền sau quyết toán: đủ tiền, thiếu tiền, thu từ đơn mới, rút chờ bị từ chối, hoàn thành, hủy, rollback, tạo hồ sơ kép/đa luồng và không ghi có Buyer trước khi đủ nguồn.
8. Chỉ cân nhắc bật `postSettlementRecovery` khi đã kiểm chứng sổ cái, số dư và dữ liệu thật trên staging.
9. Kiểm tra responsive, dark mode, API ShopClone7 chỉ Admin, SEO Admin và menu cũ VNHost.

## 6. Những phần vẫn chưa làm/không chủ trương làm tự động

- **Không làm** chuyển khoản ngân hàng tự động hoặc tự duyệt rút tiền Seller: đây là yêu cầu kinh doanh cố định của người quản trị.
- **Chưa làm** quảng cáo trả phí, Seller Premium, ngân sách chiến dịch và hóa đơn đối soát.
- **Chưa làm đầy đủ** Flash Sale toàn sàn nâng cao, giảm giá combo được phân bổ theo từng sản phẩm, mô hình chấm điểm chống gian lận được kiểm chứng.
- **Chưa có** kiểm thử end-to-end cho toàn bộ nghiệp vụ mới, real-time nhiều instance, bảo mật upload trên máy thực, build production và typecheck đầy đủ.

## 7. Bảo mật cấu hình

ZIP này kế thừa `.env` production của dự án, có thể chứa khóa bí mật/API Key thật. **Không đăng ZIP công khai**, không đưa `.env` vào git. Đảm bảo đường TCP của `clamd` chỉ có máy chủ ứng dụng truy cập; backup MongoDB và rotation khóa khi cần thiết.

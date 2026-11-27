# VNHost Marketplace V4.5 — Image Only & Quality Pass

**Ngày:** 18/11/2026. **Nguồn:** `VNHOST_MARKETPLACE_V44_SOURCE.zip` đã bàn giao. **Môi trường:** bản sao offline, không kết nối production, không ghi dữ liệu thật, không chuyển tiền, không chạy migration.

## 1. Những thay đổi thực sự đã lập trình

1. **Bằng chứng chỉ là ảnh:** giữ 3 MIME `image/png`, `image/jpeg`, `image/webp`, tối đa 512 KiB, kiểm tra signature + ClamAV (fail-closed) trước khi mã hóa lưu theo đơn. Loại bỏ API `sendDriveVideoLink`, thành phần UI nhập link Google Drive và module parser URL video. Không hỗ trợ upload hay gắn bằng chứng video.
2. **Ảnh trong Evidence Center:** Buyer/Seller có thể chọn ảnh ngay trong hồ sơ đơn (không cần điều hướng sang Chat). Sau khi upload, chọn ảnh vừa gửi và thêm ghi chú để đưa vào bằng chứng. Có xem ảnh theo yêu cầu thông qua API được xác thực và kiểm tra quyền của đơn; không tạo URL công khai. Tôn trọng hai cờ `orderChat` và `chatAttachments` của Admin.
3. **Kiểm tra quyền ở backend:** `evidenceAttachmentOptions` và `submitEvidence` chỉ nhận ảnh thuộc đơn và do chính người lập hồ sơ tải lên. API xem ảnh giới hạn MIME và quyền truy cập. Tệp lịch sử video, nếu có trong database cũ, không thể xem bằng API ảnh; tin nhắn cũ vẫn được giữ nguyên nội dung trong database nhưng giao diện thay thông tin video bằng dòng thông báo không có link để tránh quảng bá tính năng không còn hỗ trợ.
4. **Uy tín Seller:** tổng điểm điều chỉnh thủ công hiện dùng `$sum` trên **toàn bộ** nhật ký điều chỉnh đã được Admin ghi nhận. Trước đây chỉ cộng 200 mục mới nhất, dẫn tới sai tổng sau nhiều sự kiện. Giao diện vẫn giới hạn 30 mục để bảo đảm tải trang.
5. **Kiểm thử hồi quy:** cập nhật các kiểm tra mã nguồn cũ vốn so khớp cứng khoảng trắng và tên component SEO đã đổi trong các phiên bản trước; các kiểm tra tài chính/tồn kho/tranh chấp không bị xóa. Bổ sung bộ test ảnh-only mới. Không sửa nghiệp vụ chỉ để làm các regex cũ đạt.

**Không thay đổi:** `escrow = 168 giờ` từ mốc hoàn tất giao hàng, quyết toán và đối soát ví; cơ chế giữ tiền và hoàn tiền cần Admin xử lý; các tính năng khác của VNHost.

## 2. Kết quả kiểm thử tại môi trường hiện có

| Hạng mục | Kết quả | Ý nghĩa |
|---|---|---|
| `npm run test:marketplace` | **146/146 PASS**, 40 suites | Kiểm thử chính sách Node.js và static integration trong code; không phải E2E trên server |
| `node scripts/marketplace-static-smoke.cjs` | PASS | Kiểm tra cấu trúc và một số điều kiện quan trọng |
| `node scripts/marketplace-parse-check.cjs` | **982 tệp TS/TSX, 0 parse errors** | Chỉ kiểm tra cú pháp, KHÔNG kiểm tra kiểu TypeScript |
| `npm ci --offline --ignore-scripts` | **KHÔNG THÀNH CÔNG: ENOTCACHED** | Thiếu `zod-validation-error@4.0.2` trong cache, npm không thể hoàn tất offline |
| `npm run typecheck`, `npm run build`, E2E, replica-set MongoDB, ClamAV thực | **CHƯA THỂ NGHIỆM THU** | Cần cài đầy đủ dependencies và dịch vụ staging |

**Lưu ý trung thực:** 14 lỗi từ bộ test mã nguồn V4.4 không phải được chữa bằng thay đổi logic ứng dụng. Sau khi xác minh chúng đang so khớp các chuỗi chứa khoảng trắng/định dạng đã thay đổi và hai tên component SEO đã lỗi thời, test được cập nhật để kiểm tra các đoạn mã tương đương. Số test biến động vì loại bỏ các ca kiểm thử chia sẻ link video và thêm ca thử ảnh-only. Kết quả 146 PASS không thay thế kiểm thử tích hợp có database và trình duyệt.

## 3. Kiểm tra staging bắt buộc trước khi sử dụng tiền thật

1. Tạo môi trường staging độc lập và cấu hình `.env` theo `.env.example` (không đính kèm secret production vào ZIP). `npm ci`, `npm run typecheck`, `npm run build`, `npm run test:marketplace`.
2. Bật MongoDB replica set, Redis và ClamAV ở staging. Chạy `npm run db:preflight:marketplace` và kiểm tra các unique index của đơn, tệp, bằng chứng, sự kiện đánh giá.
3. Thử upload ảnh PNG/JPEG/WebP đúng định dạng; giả mạo MIME, ảnh quá 512KiB, GIF/SVG/PDF/MP4, mã độc, scanner ngắt kết nối, request đồng thời vượt giới hạn 20 ảnh/đơn.
4. Thử Buyer, Seller owner, Seller staff, Admin và người ngoài đơn truy cập ảnh; kiểm tra không rò base64/file bằng API, mã hóa khi lưu, logout thu hồi quyền và lịch sử video cũ chỉ tồn tại dạng văn bản thông báo.
5. Kiểm tra upload từ hồ sơ Evidence, lưu hồ sơ, chống gắn ảnh của người khác, thử trên mobile với `chatAttachments` bật và tắt; upload ảnh không tự mở khiếu nại.
6. Test checkout/escrow 7 ngày/worker, chặn giải ngân sớm, hoàn tiền sau quyết toán, rút tiền và tính toán Seller Reputation với hàng trăm/hàng nghìn sự kiện điều chỉnh.
7. Kiểm thử thực tế trên staging trước khi có bất kỳ quyết định đưa lên production. Bản này **chưa được chứng thực production-ready**.

## 4. Các lưu ý tương thích

- API `sendDriveVideoLink` đã **bị gỡ**; client cũ đang gọi API này sẽ gặp lỗi procedure không tồn tại. Cần cập nhật frontend đồng bộ, không dùng lại client cũ.
- Không xóa dữ liệu chat hoặc chứng cứ lịch sử, không chạy migration. Việc gỡ video chỉ ảnh hưởng cách nhập/xem mới, không xóa tệp video cũ đang lưu nơi khác nếu tồn tại.
- Mọi báo cáo V4.2–V4.4 trong ZIP là tài liệu lịch sử và có thể nhắc đến tính năng đã ngừng hỗ trợ.
- `.env` và dữ liệu nhạy cảm không có trong ZIP; `.env.example` vẫn được giữ lại.

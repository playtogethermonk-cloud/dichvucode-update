# VNHost Marketplace 4.2 + VNHost Community 1.0 — báo cáo triển khai code-first

**Trạng thái:** Mã nguồn đã được bổ sung, **chưa build, chưa typecheck, chưa kiểm thử tích hợp / production**. Bản này không được coi là bản production-ready.

**Nguồn kế thừa:** `vnhost_marketplace_v41_storefront_ux.zip`. Không xóa hoặc viết lại bộ nhận diện VNHost, đăng nhập chung, dịch vụ VNHost hiện hữu, checkout/ví/sổ cái Marketplace và chính sách Admin. Không bổ sung World Cup, cược hay dữ liệu bài viết/danh mục/sản phẩm mẫu.

## A. VNHost Community 1.0 — đã viết mã

### Database, quyền và nội dung

- Các Mongoose model mới: `ForumSettings`, `ForumCategory`, `ForumTopic`, `ForumPost`, `ForumReaction`, `ForumSubscription`, `ForumModerator`, `ForumReport`, `ForumAudit`, `ForumAttachment`. Có index cho slug, bài theo chuyên mục và trạng thái, tìm kiếm nội dung, theo dõi và báo cáo.
- Cài đặt mặc định: `enabled=false`, `postingEnabled=false`, `allowImages=false`. Admin phải **tạo chuyên mục thật** và chủ động mở diễn đàn/đăng bài; không seed dữ liệu giả.
- Công khai: danh mục, danh sách chủ đề phân trang, tìm kiếm MongoDB text, bài chi tiết, trả lời, trang kho kiến thức, hồ sơ cộng đồng. Danh mục đã tắt bị loại khỏi danh sách công khai.
- Thành viên: đăng bài thảo luận/hỏi đáp, bản nháp phía giao diện, sửa bài/câu trả lời kèm lịch sử chỉnh sửa, reaction, theo dõi, lưu chủ đề, báo cáo vi phạm, chọn câu trả lời được chấp nhận. Bài từ tài khoản mới có thể cần Moderator duyệt theo cấu hình.
- Ảnh bài viết/trả lời: endpoint `POST /api/community/upload`; chỉ PNG/JPEG/WebP tối đa 512 KB, kiểm tra magic bytes và ClamAV **fail closed**, dùng dịch vụ lưu trữ VNHost (local hoặc S3/R2 đã cấu hình). Upload video **không có**. Tệp upload tạm đã tạo nhưng chưa gắn vào bài cần công việc dọn dẹp định kỳ nếu muốn loại tệp mồ côi.
- Moderator: phân quyền theo chuyên mục, danh sách bài chờ/báo cáo, ghim/bỏ ghim, khóa/mở chủ đề, duyệt/ẩn/xóa nội dung, đánh dấu bài thành kiến thức; mỗi quyết định có nhật ký. Quyền Moderator không truy cập cấu hình tài chính, ví hoặc nhà cung cấp ShopClone7.
- Admin: bật/tắt, giới hạn bài/trả lời, tuổi tài khoản tối thiểu, quyền đăng theo chuyên mục, cài đặt Moderator, nhật ký hành động. Không có bài/chuyên mục khởi tạo giả.
- Hồ sơ cộng đồng: tên/ảnh công khai, số đóng góp, câu trả lời được chấp nhận. Nhãn Buyer đã mua chỉ hiện khi người dùng **bật công khai** và backend tìm được đơn hoàn tất tương ứng; không công khai dữ liệu đơn hàng, tài khoản, số dư.
- Liên kết cộng đồng từ trang shop/trang sản phẩm khi chức năng đã mở; bài viết sản phẩm sử dụng liên kết ID thật. Nội dung diễn đàn không làm tăng sao/độ tin cậy giao dịch Marketplace.
- Thông báo trả lời trong cộng đồng dùng hệ thống Notification VNHost. Hiện việc gửi cho follower là **best-effort, tối đa 100 follower mỗi lần**, chưa phải hàng đợi phát tán bền vững có retry/dead-letter.
- Metadata SEO chủ đề, sitemap chỉ chứa chủ đề/chuyên mục công khai khi diễn đàn bật.

### Route Community

`/community`, `/community/category/[slug]`, `/community/topic/[slug]`, `/community/search`, `/community/new`, `/community/saved`, `/community/knowledge`, `/community/member/[username]`, `/community/moderation`, `/adminPanel/community`.

Tất cả trang công khai giữ `VnhostPublicShell`; Admin sử dụng AdminShell/menu gốc. Navbar/mục Cộng đồng xuất hiện theo trạng thái bật tắt, menu mobile VNHost sử dụng nút mở/đóng, overlay và vùng cuộn.

## B. Marketplace 4.2 — đã viết mã

1. **Ảnh và chi tiết sản phẩm:** khi sản phẩm chính chưa có ảnh, lấy ảnh từ biến thể đang hoạt động; hỗ trợ gallery, phóng to. Tách client chi tiết và có server-side prefetch/hydration, skeleton/loading.
2. **Bộ lọc/điều hướng:** giữ tìm kiếm, bộ lọc, sort và trang ở URL Marketplace; bộ lọc giá cập nhật có debounce thay vì yêu cầu bấm nút áp dụng riêng.
3. **Xếp hạng hữu cơ:** model cấu hình ngưỡng giá trị đơn (hiện Marketplace là VND) và tuổi Buyer; tính điểm từ đơn hoàn tất, Buyer phân biệt, không tự mua, trừ đơn giá trị quá thấp, giới hạn đếm lặp; có Admin config và MongoDB lease worker. Chưa tích hợp phát hiện mọi nhóm tài khoản liên quan/điều tra gian lận sâu. Quảng cáo được tách khỏi điểm hữu cơ.
4. **Hủy đơn trước giao:** Buyer nhập lý do tại chi tiết đơn, trạng thái `CANCELLING`/`CANCELLED`/`RECONCILING`; điều kiện tự giải phóng tiền giữ rất hẹp: **đơn Seller MANUAL, chờ Seller, chưa giao, không tranh chấp, tiền còn RESERVED**. Không tự hoàn nếu đã gọi API, phát sinh phí nhà cung cấp, giao một phần hay trạng thái tiền không rõ. Có khóa trạng thái chống hủy trùng và đối soát thất bại; không tạo ví mới.
5. **Kho Seller:** phân trang mã kho; chủ gian hàng có quyền xem mã AVAILABLE để kiểm tra và lưu vết; xóa mềm sản phẩm có ràng buộc bảo vệ đơn/hàng đang giữ; tài nguyên chưa bán có thể chuyển sang sản phẩm cùng shop nếu đáp ứng điều kiện; giữ liên kết lô/kho để truy vết.
6. **Trung tâm tin nhắn:** `/customer/marketplace/inbox` tổng hợp hội thoại hỏi shop và chat theo đơn của chính tài khoản; liên kết tới trang hội thoại gốc. Đây là **trang danh sách tập trung, chưa phải hộp chat realtime thay thế**.
7. **Thông báo:** mở rộng phân loại `message`, `community`, các bộ lọc tin nhắn/cộng đồng/đơn hàng/hệ thống; giữ backend Notification cũ.
8. **Responsive VNHost:** mở menu mobile có backdrop, vùng cuộn trong navbar gốc; các trang Community và marketplace dùng theme VNHost, không tạo website UI khác.
9. **Đa node mức cơ bản:** nếu `VNHOST_MULTI_NODE=true`, Node yêu cầu `REDIS_URL` và dùng `ioredis` sẵn có cho broadcast một số tín hiệu realtime và rate limit WebSocket giữa node; cờ `VNHOST_WORKER_NODE=true` quyết định node chạy worker singleton theo cấu hình, tránh mỗi node tự chạy timer. Có script preflight môi trường (chỉ đọc).
10. **Index:** mở rộng `scripts/marketplace-create-indexes.ts` cho forum và ranking.

### Route Marketplace/Admin mới liên quan

`/adminPanel/marketplace/ranking`, `/customer/marketplace/inbox`, các đường dẫn Community ở trên. Các đường dẫn và menu cũ của VNHost/Marketplace 4.1 vẫn được giữ.

## C. Đã viết mã một phần, nhưng CHƯA thể coi là hoàn tất

- **Cache dùng chung đa node:** chưa có Next.js distributed cache handler + đồng bộ tag invalidation + kiểm chứng consistency. Prefetch trang sản phẩm không có nghĩa toàn bộ cache phân tán đã hoàn chỉnh.
- **Realtime đa node:** Pub/Sub `ioredis` dùng cho tập hợp sự kiện phát thông báo và giới hạn kết nối; chưa phải Redis Adapter đầy đủ cho Socket.IO room membership, ACK và replay khi kết nối lại.
- **Worker failover:** mới chỉ định node chạy worker theo biến môi trường. Không có tự chuyển worker sang máy khác khi máy đó dừng, cũng chưa có lease/fencing đồng bộ cho tất cả legacy workers.
- **Retry notification:** chưa có durable outbox, tự nhận lại job chết giữa chừng, dead-letter và retry backoff bền vững cho mọi loại thông báo.
- **Storage đa máy chủ:** adapter S3/R2 VNHost có thể dùng chung nếu cấu hình đúng; chưa có resumable multipart upload/tái tiếp tục phiên upload ở node khác. Lưu local vẫn là dữ liệu cục bộ.
- **Load balancing/backup/rollback:** chưa có xác nhận cấu hình Nginx/ingress, Docker parity, backup/restore được thử, migration rollback và cảnh báo metrics của hệ thống thực tế.
- **Định danh email:** chưa thay đổi chuẩn hóa email alias theo từng nhà cung cấp (không nên mặc định gộp dấu `.`/`+` của mọi hệ thống email).
- **Giao diện:** đã bổ sung nhiều thành phần, nhưng chưa kiểm thử trực quan toàn bộ mobile, dark mode, trang đặt hàng và Seller Admin trên trình duyệt thật.
- **Chống gian lận:** ranking loại giao dịch cơ bản theo chính sách; chưa chứng minh được phát hiện toàn bộ giao dịch có quan hệ nhiều tài khoản.
- **Diễn đàn:** phân quyền, tìm kiếm, trang, soạn thảo và moderation đã có nhưng chưa nghiệm thu lưu ảnh/ClamAV, spam đa node, hiệu năng lượng lớn. Phát tán follower 100 người là giới hạn hiện tại.

## D. Nguyên tắc giữ nguyên

- Sidebar Buyer vẫn **Mua tài nguyên → Khám phá gian hàng → Lịch sử mua**, không thêm Seller menu vào đó.
- ShopClone7 API chỉ dành cho Admin, Seller không được kết nối nhà cung cấp.
- Rút tiền Seller chỉ được Admin duyệt và chuyển thủ công, không tạo tự động chuyển ngân hàng.
- Chat đơn chỉ được upload ảnh, video chỉ chia sẻ bằng liên kết Google Drive theo chính sách cũ.
- Không chèn sản phẩm, diễn đàn, doanh thu hay thống kê demo vào MongoDB.
- Không thay thế theme/header/navbar/sidebar/footer VNHost, không xóa dịch vụ Hosting/VPS/Proxy/Domain cũ.
- Các công tắc kinh doanh mới mặc định **tắt** cho tới khi Admin duyệt và thử nghiệm. Tắt mở hoạt động mới không được hủy nghĩa vụ tiền/đơn hàng cũ.

## E. Trước khi vận hành

1. **Bảo mật:** ZIP kế thừa `.env` từ mã nguồn gốc, có thể chứa thông tin nhạy cảm. Không đẩy public hoặc chia sẻ không kiểm soát. Nên chuyển secret vào secret manager trước khi triển khai và luân chuyển khóa nếu đã lộ.
2. `npm ci` và thiết lập database, ClamAV, storage theo môi trường của bạn.
3. Chạy `npm run typecheck`, `npm run build` và bộ test hiện tại sau khi bạn quyết định nghiệm thu. **Đợt code-first này chưa chạy các bước trên.**
4. Chạy script tạo index MongoDB theo quy trình có kiểm soát; xác minh `text` index và quyền DB. Kiểm tra replica set cho transaction ví/kho.
5. Vào `/adminPanel/community`, tạo chuyên mục thật, cài Moderator và chỉ mở `enabled`/`postingEnabled` khi đã kiểm tra quyền, nội dung và chống spam. Ảnh Community cần ClamAV hoạt động, đặt `allowImages` khi sẵn sàng.
6. Đa node là **tùy chọn**, mặc định giữ như cũ. Khi bật `VNHOST_MULTI_NODE=true`, cung cấp Redis chung, cấu hình đúng một node `VNHOST_WORKER_NODE=true` và theo dõi failover thủ công hoặc qua orchestration. **Không bật multi-node production chỉ dựa vào patch này.**
7. Test thực tế hủy đơn Seller MANUAL/giữ tiền, đơn API không được hủy tự động, kho bảo lưu, profile ẩn danh, category disabled, quyền Moderator và ảnh nhiễm mã độc. Cần load test trước khi chạy nhiều node.

## F. Kiểm tra được thực hiện

- Quét cú pháp bằng TypeScript AST parser trên **1.006 tệp TS/TSX/JS/MJS/CJS trong `src`, `scripts` và entry server** trước khi đóng gói: **0 lỗi parse**. Đây chỉ là kiểm tra cú pháp, không xác minh type, Next.js build, runtime hay tính đúng đắn giao dịch.
- Toàn bộ bản phát hành ZIP sẽ được kiểm tra CRC/`testzip()` trong bước đóng gói.

**Tóm lại:** đây là mã nguồn tích hợp Community 1.0 và nhiều tính năng Marketplace 4.2 đáng kể theo yêu cầu **code-first**. Một số tính năng vận hành ở quy mô nhiều node vẫn mới là nền tảng hoặc cấu hình; chưa có bằng chứng để tuyên bố hoàn thiện production.

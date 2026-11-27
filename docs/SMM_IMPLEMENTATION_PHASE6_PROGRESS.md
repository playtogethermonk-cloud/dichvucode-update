# VNHOST V4.5.4 / SMMPANEL2 — Báo cáo triển khai tiếp theo (kiểm chứng trên file thật)

Ngày đối chiếu: 2026-11-21. **Chưa hoàn thành 29/29. Không tạo ZIP. Không deploy.**

## 0. Phát hiện lệch trạng thái quan trọng

Đầu lượt này, `/mnt/data/vnhost_smm_implementation/worktree/` chỉ có thư mục `docs/`, **không có mã nguồn được mô tả trong các báo cáo Phase 2–5**. Đã phục hồi trực tiếp 1.851 file từ `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip` vào thư mục làm việc, giữ nguyên tài liệu cũ. Không trích xuất `.env` từ ZIP VNHOST gốc. Cấu hình `.env.example` được phục hồi theo mẫu cũ nhưng đã xóa trắng các giá trị bí mật/nhạy cảm, sau đó bổ sung cờ SMM mặc định tắt.

Do đó, các thông báo hoàn thành từng phần trong Phase 2–5 **không tự động tính là mã tồn tại hoặc đã nghiệm thu**. Phần mã dưới đây đã được tạo/đối chiếu thực tế trong lượt này; các tính năng không có file tương ứng vẫn được tính là còn thiếu.

## 1. Chức năng được đưa vào mã nguồn trong lượt này

### C09 (một phần): API SMMv2 chỉ đọc, khóa tách biệt

- `/api/v2` nhận **POST `application/x-www-form-urlencoded`** với `key` + `action=services|balance|status`.
- `add`, `cancel`, `refill` và các action khác đều bị chặn 403; không kích hoạt live checkout.
- Tạo, thu hồi và xem danh sách API key SMM qua tRPC và `/smm/api`. Khóa gốc chỉ trả về lúc tạo, DB lưu SHA-256 hash, một key active/user (unique partial index), không dùng key/scope `*` của API VNHOST cũ.
- Chủ sở hữu key được kiểm tra trạng thái banned; số lượt gọi/phút được tăng nguyên tử trong MongoDB, danh sách IPv4/CIDR có thể ràng buộc. Nếu cần IP whitelist, chỉ cấu hình `SMM_TRUSTED_IP_HEADER` sau khi reverse proxy được chứng minh loại bỏ/ghi lại header client tự gửi; nếu không truy xuất được IP đáng tin, khóa whitelist bị từ chối.
- Hạn chế dữ liệu POST 8 KiB (đọc stream có giới hạn), chống duplicate `key`/`action`/`order`, từ chối request sai định dạng. Không đưa khóa vào URL/truy vấn hoặc log.
- `services` trả **ID MongoDB chuỗi**, giá VND/1000. Chưa có numeric aliases và chưa tương thích đầy đủ mọi đại lý SMMv2.
- `status` chỉ đọc đơn thuộc `userId` của khóa; chưa hỗ trợ multi-status và không làm thay đổi trạng thái tiền.

### A01/A02/A03 (một phần): xem trước lịch và giữ batch trong QA

- `src/lib/smm/plan.ts`: lập kế hoạch tối đa 20 link, 20 đợt, 200 child; tổng số lượng/link chia chính xác, lịch chạy ISO có múi giờ, từ chối đợt có số lượng ngoài min/max, báo giá làm tròn từng child và cộng BigInt; có fingerprint.
- `/smm/plan`: giao diện chọn dịch vụ, link, tổng số lượng, số đợt, khoảng cách, giờ chạy, xem giá/tiến độ dự kiến.
- `SmmBatch`, fields `batchId`/`batchChildIndex`/`reservedVnd`/`scheduledAt` trên `SmmOrder`, trạng thái `HELD` và `CANCELED` trên `SmmJob`.
- `createSmmTestBatch` dùng transaction MongoDB: kiểm tra dịch vụ **Default**/NCC (chưa nhận các loại cần payload đặc biệt), tính giá, kiểm tra ví khả dụng, tăng `reservedMoney` **không thay `money`**, tạo batch, tối đa 200 child, 200 ledger RESERVE/APPLIED và 200 job DISPATCH/**HELD**. Không có worker gửi các job này.
- `cancelSmmTestBatch`: chỉ khi **toàn bộ** child còn `RESERVED`, jobs `HELD` và ledger từng child khớp; giải phóng tổng tiền giữ, tạo RELEASE và hủy batch/child/job trong cùng transaction. Gọi lại sau CANCELED không giải phóng lần hai.
- Bảo vệ 5 yếu tố: `NODE_ENV` dev/test, `SMM_MODE=mock`, tên database `smm_*_test`, `SMM_TEST_BATCH_ENABLED=true`, và `SMM_TEST_CHECKOUT_ACK=I_ACCEPT_TEST_WALLET_MUTATIONS`. Kiểm tra cờ được thực hiện **trước** khi kết nối DB; tên DB được xác nhận **sau** khi kết nối.
- Không có live dispatcher, live order submit, batch auto dispatch, partial child capture/refund. Các bước trên mới được kiểm tra tĩnh, chưa thử transactional thật.

### C06/C08 (một phần): quan sát NCC không quyết toán

- `src/lib/smm/status.ts` chuẩn hóa trạng thái và `start_count`/`remains` từ NCC.
- `SmmObservation` lưu trạng thái quan sát theo hash, thời điểm đầu/cuối; admin xem 100 đơn gần nhất và gọi `status` thủ công nếu có `upstreamOrderId`, nhà cung cấp active, `SMM_MODE=live`.
- **Không tự cập nhật `SmmOrder.status` từ quan sát**, không trừ tiền, không hoàn tiền. Trạng thái `UNKNOWN_UPSTREAM` vẫn đòi hỏi đối soát riêng.

### Kiểm tra database và bảo toàn VNHOST

- `scripts/smm-db-preflight.ts`: **chỉ đọc** MongoDB hello và 8 unique indexes của SMM, fail nếu thiếu index hoặc replica set/mongos; không tự tạo hoặc xóa index.
- `npm run db:preflight:smm` được thêm vào `package.json` (chưa chạy vì môi trường không có DB test).
- Không sửa mã nguồn ví/agency/Hosting/VPS/Marketplace hiện hữu.

## 2. Kiểm thử thực tế đã chạy

- `node --experimental-strip-types --test tests/smm-*.test.mjs`: **22/22 PASS** (logic tách khỏi DB + static assertions). Đây KHÔNG phải kiểm thử giao dịch.
- `node --test tests/marketplace-*.test.mjs`: **175/175 PASS**.
- `node scripts/marketplace-static-smoke.cjs`: PASS.
- `node scripts/marketplace-parse-check.cjs`: **1.022 file, 0 lỗi cú pháp**.
- Kiểm tra riêng 21 file TS/TSX mới/sửa và import tương đối: PASS.
- `npm run typecheck`, `npm run build`, `npm run db:preflight:smm`, test giao dịch MongoDB thật, test provider thật: **CHƯA CHẠY/CHƯA PASS**. `node_modules` chưa được cài trong môi trường hiện tại, không có MongoDB replica set để test.

**Không được coi 22/22 + 175/175 là bằng chứng đã đạt production.**

## 3. Bảng kiểm 29 mục đã chọn — theo MÃ NGUỒN CÒN TỒN TẠI

| Mã | Trạng thái hiện tại (chưa nghiệm thu) |
| --- | --- |
| C01 | Có model/NCC admin/test kết nối từ P1; chưa test NCC thật |
| C02 | Có đồng bộ catalog từ P1; chưa test upstream thật, lỗi mạng |
| C03 | Có markup và báo giá từ P1; chưa có đầy đủ chính sách giá nâng cao |
| C04 | Có trang danh mục/báo giá; chưa có đặt đơn live |
| C05 | Chỉ có giữ/giải phóng ngân sách batch trên MongoDB **test** trong mã; chưa kiểm thử DB |
| C06 | Chỉ đọc và lưu bằng chứng NCC, chưa tự quyết toán/hoàn tiền |
| C07 | Chưa có gửi cancel/refill NCC hoặc lifecycle hoàn chỉnh |
| C08 | Admin NCC/catalog và danh sách đơn/quan sát cơ bản |
| C09 | API SMMv2 **chỉ đọc**, thiếu write, aliases, nhiều đơn |
| C10 | Chưa có báo cáo SMM doanh thu/giá vốn/lợi nhuận hoàn chỉnh |
| A01 | Preview và batch QA, chưa có scheduler live |
| A02 | Preview chia đợt và batch QA, chưa dispatch live |
| A03 | Preview tối đa 20 link và batch QA, chưa mua thật |
| A04 | Chưa có AI nội dung bình luận trong mã hiện tại |
| A05 | Chưa có pricing VIP/CTV/đại lý đầy đủ trong mã hiện tại |
| A06 | Chưa tích hợp AI Chat vào danh mục SMM |
| A07 | Chưa nối queue thông báo đơn SMM |
| A08 | Chưa nối coupon/affiliate/promotion sang SMM |
| A09 | Chưa nâng cấp ticket hỗ trợ nhanh |
| A10 | Chưa có migration MySQL SMM chọn lọc |
| A11 | Chưa có Child Panel/tenant |
| A12 | Chưa có admin API xử lý đơn thủ công |
| X02 | Chưa có đa tiền tệ SMM toàn hệ thống |
| X03 | Chưa có i18n VNHOST/SMM đầy đủ |
| X04 | Chưa có RBAC theo chức năng thay cho admin flag |
| X05 | Chưa có quản lý phiên nâng cao bổ sung |
| X06 | Chưa có menu/theme động bổ sung |
| X07 | Chưa có retention và UTM opt-in bổ sung |
| X08 | Chưa có quy trình hỗ trợ phiên khách có ủy quyền |

**X01 không nằm trong phạm vi.**

## 4. Điều kiện khởi động kiểm thử MongoDB QA

1. Cài dependencies từ lockfile trên máy thử nghiệm với Node tương thích; `npm ci`, `npm run typecheck`, `npm run build`.
2. Tạo MongoDB replica set **hoàn toàn riêng**, tên database `smm_qa_test` (hoặc định dạng `smm_*_test`). Tuyệt đối không sao chép production DB/secret.
3. Set riêng `NODE_ENV=development`, `SMM_MODE=mock`, `SMM_TEST_BATCH_ENABLED=true`, `SMM_TEST_CHECKOUT_ACK=I_ACCEPT_TEST_WALLET_MUTATIONS`. Các cờ mặc định trong `.env.example` là OFF.
4. Tạo indexes cho các **collection SMM mới** trong DB QA theo schema; chạy `npm run db:preflight:smm` để xác minh. Preflight chỉ đọc và sẽ báo FAIL khi thiếu index.
5. Với user ví giả, test 1 batch / 200 child: `User.money` bất biến, `reservedMoney` tăng đúng tổng, số lượng order/ledger/job khớp, tất cả job HELD.
6. Test gọi cùng idempotency key 2 lần, khác payload, 2 request đồng thời; test rollback khi lỗi giữa transaction; test huỷ lặp và huỷ đồng thời, không hoàn tiền hai lần.
7. Test revoked SMM key, banned owner, IP whitelist qua proxy đáng tin, 31st request/minute, status không đọc được đơn khác khách, action add/cancel/refill 403.
8. Test regression nạp tiền, mua Hosting/VPS/Marketplace và affiliate trước bất kỳ rollout nào. **Không mở live dispatch khi còn thiếu C05–C07.**

## 5. Giới hạn quan trọng

Mã Phase 6 được bổ sung trên baseline P0/P1 đã khôi phục; đây không phải bằng chứng các bản Phase 2–5 trước đó còn đầy đủ. Chưa có database, nhà cung cấp hoặc staging để xác minh các transaction, chưa cài node_modules. Không chạy các thao tác làm thay đổi dữ liệu production. Không tạo ZIP.

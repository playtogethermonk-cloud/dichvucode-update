# VNHost Marketplace 2.0 — Phase 3 đến Phase 6: Báo cáo tiếp tục phát triển

Ngày: 17/11/2026  
Bắt đầu từ: `vnhost_marketplace_phase2.zip`  
Trạng thái: **Bản mã nguồn tiếp tục triển khai + test offline. Chưa build Next.js thành công và chưa nghiệm thu production.**

## Những gì đã sửa/bổ sung bằng mã nguồn

**Phase 3 — Backend và xử lý giao dịch**

- Refactor checkout một sản phẩm qua transaction giỏ hàng đa Seller; xử lý đơn, trừ/giữ ví, khóa hàng cùng một transaction MongoDB.
- Gắn idempotency key với nội dung giỏ qua SHA-256; key cũ dùng với giỏ khác bị từ chối. Xử lý cuộc đua hai checkout có cùng key và không để lỗi gửi thông báo xảy ra sau commit làm báo checkout thất bại.
- Duyệt Seller + tạo Store trong cùng transaction; đảm bảo tính nhất quán.
- Mã nguồn `scripts/marketplace-db-preflight.ts` kiểm tra transaction với **database staging/test**, từ chối DB production.

**Phase 4 — Frontend/mobile**

- Giữ menu cha–con gốc cho 8 nhóm dịch vụ cùng các đường dẫn VNHost cũ; bổ sung menu Tài chính và rút tiền trong Seller Center.
- Đồng bộ giới hạn số lượng mua trên trang chi tiết sản phẩm với backend (20 tài nguyên/sản phẩm/lượt).
- Các trang Buyer, Seller và Admin vốn đã responsive từ Phase 1/2 được giữ lại, có checklist test 320–1920px. **Chưa chạy kiểm thử trình duyệt thực tế.**

**Phase 5 — API ShopClone7, đối soát và bảo mật**

- Chỉ tài khoản Admin vận hành riêng, được cấu hình qua `MARKETPLACE_OFFICIAL_OWNER_ID`, làm chủ gian hàng `vnhost-official` của nguồn API; không tự gán cho bất kỳ Admin nào nhập sản phẩm đầu tiên.
- Cả checkout và worker kiểm tra chéo gian hàng chính thức, quyền Admin, chủ sản phẩm và hình thức `SUPPLIER_API`; Seller không có quyền nguồn API.
- Đối soát API qua Admin: quyết định `NOT_PURCHASED` trả lại tiền giữ + cập nhật đơn/attempt bằng transaction; quyết định `CONFIRMED` chỉ dùng dữ liệu giao hàng đã được xác minh và không mua lại.
- Ghi Admin, thời điểm và ghi chú đối soát trong `MarketplaceSupplierAttempt`.
- Trước khi gọi nhà cung cấp, kiểm tra DNS/IP công khai và chặn localhost/địa chỉ private; **vẫn cần outbound firewall** để ngăn DNS rebinding.
- `MARKETPLACE_ENABLE_LIVE_API_PURCHASES=false` mặc định.

**Phase 6 — Kiểm tra và hướng dẫn chạy thử**

- `npm run test:marketplace`: **15/15 bài test PASS** (logic phí, trạng thái, idempotency, quyền API, chặn IP private, giữ menu cũ và các route).
- `node scripts/marketplace-parse-check.cjs`: **868 file TS/TSX, 0 lỗi cú pháp**.
- `scripts/marketplace-build-local.sh`: chạy `npm ci`, test, typecheck, `next build` trên máy có npm registry.
- `docs/VNHOST_PHASE3_6_TEST_GUIDE.md`: bảng 23 kịch bản kiểm tra thực tế trên staging, cách chạy script, cron worker, biến môi trường.

## Trạng thái build/thử nghiệm tại môi trường hiện tại

- `npm ping`: **FAIL** (`EAI_AGAIN registry.npmjs.org`).
- `npm ci --offline`: **FAIL** (`ENOTCACHED zod-validation-error@4.0.2`).
- `npm run build`: **FAIL — `sh: 1: next: not found`** do chưa cài packages.
- `npm run typecheck`: **CHƯA THỂ KẾT LUẬN** do thiếu packages/types (`Cannot find module 'mongoose'`, `react`, `next`...).
- MongoDB replica set thực: **CHƯA TEST** (không có MongoDB ở môi trường hiện tại).
- Provider API ShopClone7 thật: **CHƯA TEST** (không có tài khoản/endpoint thử nghiệm). Không gửi yêu cầu mua bằng tiền thật.
- Responsive browser/E2E thực: **CHƯA TEST** (không có Next.js chạy được).

**Do đó chưa thể xác nhận Phase 3–6 đã nghiệm thu hoàn toàn.** Mã nguồn đã có thêm các thay đổi cụ thể và test offline, nhưng phải build/test staging tại máy/server của bạn trước khi mở giao dịch.

## Việc bạn cần làm để tự test

1. Giải nén `vnhost_marketplace_phase3_6_dev.zip` trên máy có npm internet.
2. Điền `.env.local` dựa trên `.env.example`, dùng **MongoDB staging replica set** và API test.
3. Chạy `bash scripts/marketplace-build-local.sh`.
4. Nếu build thành công, chạy `npm run db:preflight:marketplace` với `MARKETPLACE_PREFLIGHT_TEST_DB=I_UNDERSTAND_THIS_IS_TEST_DB` và biến `MONGODB_URI` trỏ DB test.
5. Kiểm tra từng trường hợp trong `docs/VNHOST_PHASE3_6_TEST_GUIDE.md`.
6. Chỉ khi tất cả kiểm thử tiền/đơn/đối soát đạt và có phương án rollback mới bật live supplier API.

## Các vấn đề chưa nằm trong phạm vi bản này

- Chưa có test tải cao, e2e, kiểm thử MongoDB thực, thử API nhà cung cấp live, hoặc xác minh chuyển khoản ngân hàng.
- Chưa phát triển chuyển tiền ngân hàng tự động, trả tiền một phần hay giao từng phần.
- Bảo mật DNS rebind cần firewall; kiểm thử hardening và giám sát production vẫn là bắt buộc.

**Thông điệp quan trọng:** đây là *mã nguồn để chạy build thật*, không phải ZIP chứa `.next` đã build thành công.

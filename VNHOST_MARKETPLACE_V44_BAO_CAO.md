# VNHost Marketplace V4.4 — Báo cáo nâng cấp Trust & Safety

**Ngày thực hiện:** 18/11/2026. **Nguồn mã:** `VNHOST_MARKETPLACE_V43_SOURCE.zip` / bản V4.3 đã bàn giao. **Tài liệu tham khảo tính năng:** `gcmmo2.txt` do người dùng cung cấp. **Phạm vi:** chỉ sửa bản sao mã nguồn offline, **không** triển khai production, **không** kết nối MongoDB/Redis thật, **không** chuyển tiền hay chạy migration.

## 1. Tổng kết chính xác

V4.4 **đã thêm mã nguồn** cho tám chủ đề Trust & Safety đã đề xuất, tận dụng các thành phần có sẵn ở V4.3. Các workflow mới về chế tài, bằng chứng và điểm uy tín có schema MongoDB + tRPC API + trang giao diện để tiếp tục kiểm thử staging. Đây **không phải bản đã nghiệm thu production**. Chưa có bằng chứng chạy đúng Next.js build, typecheck có dependencies, MongoDB replica set, đối soát ví, E2E và vận hành thực tế.

| Chủ đề | Kết quả mã V4.4 | Điểm chưa hoàn chỉnh / giới hạn |
|---|---|---|
| Seller Reputation | `getSellerReputation`: khởi điểm 100, cộng/trừ từ đơn hoàn tất, rating có xác minh, chậm giao, điều chỉnh Admin; giới hạn điểm đơn 5/Buyer/ngày, đánh giá 3/Buyer/ngày; hiển thị tại shop công khai và `/seller/trust` | Trạng thái `sellerLostDisputes` **chưa có nguồn kết luận định lượng tin cậy, tạm bằng 0**. Điểm không được tự động ưu tiên hiển thị hoặc khóa shop. Điểm giao dịch 180 ngày có thể thay đổi khi dữ liệu ra khỏi cửa sổ. Cần benchmark/QA DB. |
| Enforcement 4 cấp | Schema `MarketplaceSellerSanction` có hồ sơ, Admin, level, lý do, thời hạn, thu hồi. Chỉ ban hành từ `MarketplaceRiskCase` đã kết luận; Seller xem và có đường kháng nghị qua màn hình Risk. Cấp 2 chặn viết sản phẩm; cấp 3–4 chặn checkout Seller trong transaction. | Không tự tịch thu, đóng băng ví, khóa IP hay cấm liên đới. Cấp 4 vô thời hạn nhưng vẫn thu hồi được. Quyết định đồng thời với checkout cần kiểm thử race/concurrency trên staging. Các thao tác Seller ngoài create/edit/toggle phải được QA riêng. |
| Evidence Center | Schema `MarketplaceEvidence` tham chiếu attachment ảnh mã hóa của chat đơn; Buyer/Seller được gắn tệp của chính mình vào hồ sơ, đọc theo quyền tham gia đơn; Admin xem metadata; giới hạn số lượng và chống gắn trùng cùng tệp. Có giao diện ngay trang đơn. | Upload phụ thuộc cờ `chatAttachments` và hiện **chỉ hỗ trợ ảnh** qua cơ chế chat V4.3; chưa có upload video trực tiếp hoặc scan video. Bằng chứng text không được coi là chứng cứ đã kiểm chứng. |
| Warranty | Seller tạo sản phẩm mới có mặc định 24 giờ qua input; bổ sung `serviceDurationDays` tùy chọn trên sản phẩm và snapshot vào đơn. Giữ nguyên luồng claim/replacement và warranty snapshot trong V4.3. | Hàng cũ giữ warranty đã mua và các default/fallback legacy 48 giờ. Chưa thiết kế bảng policy linh hoạt theo từng loại sự cố. Không tự đổi cam kết quá khứ. |
| Pro-rata Refund | Bộ hàm thuần đề xuất số tiền hoàn theo thời gian còn lại; API xem cho Buyer/Seller/Admin trên đơn đã thanh toán, đã giao và có thời hạn dịch vụ snapshot; hiển thị tại chi tiết đơn/Admin. | **Không tự hoàn tiền**; cần Admin đối chiếu lỗi, tranh chấp và mở quy trình hoàn tiền tài chính đang có; không thể tự giải quyết refund sau quyết toán. |
| Risk Detection | Tận dụng risk watchlist V4.3; thêm Admin signals về hash kho trùng giữa các shop (lấy mẫu đến 100.000 dòng mới nhất trong 30 ngày) và cụm đánh giá 5 sao dồn trong 30 ngày. Chỉ trả tổng hợp, không tiết lộ hash/key. | Tín hiệu có dương tính giả, không tự thi hành xử phạt. Cần kiểm thử hiệu năng MongoDB/giới hạn tải. Không có máy học hoặc quyết định tự động. |
| Search UX | Ctrl+K/Cmd+K lấy focus và chọn nội dung tại tìm kiếm catalog trên trang marketplace hiện có. | Chưa phải command palette trên mọi trang của VNHost. Giữ query, filter, SEO hiện hữu. |
| Seller Trust Dashboard | Trang `/seller/trust` hiển thị điểm, số liệu, lịch sử điều chỉnh, chế tài và đường kháng nghị; Admin `/adminPanel/marketplace/safety` xử lý cùng dữ liệu. | Cần UI QA trên điện thoại và phân quyền theo session thực tế. |

**Escrow 7 ngày:** không thay đổi `168 giờ` của V4.3, cơ chế snapshot theo đơn và worker quyết toán hiện hữu. V4.4 chỉ **đề xuất** tiền hoàn, không tự động giải ngân, không tự thay ví/ledger.

## 2. Các file mới chính

- `src/features/marketplace/trust-safety-policy.mjs` — score, mức chế tài, công thức pro-rata thuần.
- `src/features/marketplace/trust-safety-models.ts` — sanction, reputation adjustment và evidence, index unique và tham chiếu.
- `src/features/marketplace/trust-safety.ts` — tính điểm từ dữ liệu, kiểm soát lệnh bán/đăng bán.
- `src/trpc/routers/marketplace-safety.router.ts` — tRPC Buyer/Seller/Admin, tra cứu và thao tác an toàn.
- `src/components/marketplace/trust-evidence-panel.tsx` — bằng chứng và tham khảo refund tại trang đơn.
- `src/app/seller/trust/page.tsx`, `src/app/adminPanel/marketplace/safety/page.tsx` — dashboard.
- `tests/marketplace-safety-v44.test.mjs` — 13 unit/static integration assertions mới.

Cùng 14 file sửa kế thừa bao gồm checkout `cart.ts` (sanction check nằm trong transaction), schema `models.ts`, Seller product CRUD, product detail, storefront, order details, router registration, links Seller/Admin và UX tìm kiếm. Danh sách chính xác xem `VNHOST_MARKETPLACE_V44_CHANGED_FILES.txt`.

## 3. Kiểm thử offline

| Kiểm tra | Kết quả |
|---|---|
| Unit/static test V4.4 | **13/13 PASS** |
| Bộ Marketplace tổng thể | **140 test; 126 PASS, 14 FAIL** |
| Đối chiếu V4.3 | **127 test; 113 PASS, 14 FAIL**; không gia tăng số lỗi đang biết |
| `node scripts/marketplace-static-smoke.cjs` | **PASS** |
| `node scripts/marketplace-parse-check.cjs` | **982 TS/TSX; 0 lỗi parse** |
| `tsc --noEmit` khi chưa có deps | **KHÔNG ĐẠT / KHÔNG CÓ GIÁ TRỊ NGHIỆM THU**: 31.686 diagnostic phần lớn do thiếu npm/React/Next/Mongoose/Zod; phải `npm ci` trước |
| Next.js build, end-to-end, replica set, wallet, real API | **CHƯA CHẠY / CHƯA NGHIỆM THU** |

Các test đã có 14 lỗi cũ nằm trong nhóm partial delivery, premium/ads, Flash Sale, bundle, risk, quote, SEO. Không khẳng định lỗi cũ là lỗi chức năng nếu chưa có môi trường chạy đầy đủ. Các test mới mới chỉ kiểm chứng chính sách thuần và những điểm nối ở mức mã nguồn; **không** thay thế integration testing.

## 4. Checklist staging bắt buộc trước khi triển khai

1. **Giữ nguyên ZIP V4.3** làm mốc rollback. Cấu hình `.env` bằng secrets của môi trường thử nghiệm; không đưa `.env` vào version control.
2. `npm ci`; `npm run typecheck`; `npm run build`; `npm run test:marketplace`. Sửa lỗi trước khi tiếp tục.
3. Dựng MongoDB replica set staging (và Redis/worker nếu sử dụng); chạy `npm run db:preflight:marketplace`. Kiểm tra index unique cho `MarketplaceSellerSanction.caseId`, `MarketplaceReputationAdjustment.caseId`, `MarketplaceEvidence.(orderId,attachmentId)`.
4. Thử Seller mới/cũ, Buyer, Seller Staff, Admin, non-admin, shop tạm khóa; test xung đột sanction với checkout đồng thời và tính toàn vẹn ledger; test update sản phẩm và dữ liệu snapshot bảo hành/service.
5. Thử upload ảnh khi `chatAttachments` bật, đảm bảo Buyer/Seller không tham chiếu tệp của nhau, Admin không thể lấy bí mật không có quyền; quét nội dung và quyền riêng tư.
6. Soát công thức pro-rata theo thời điểm bắt đầu/kết thúc, đã hoàn một phần, giá thanh toán thực, số lượng, VAT/giảm giá và điều khoản dịch vụ. **Không** chuyển tiền từ hàm đề xuất.
7. Benchmark aggregation uy tín và anomaly theo kích thước MongoDB, thêm index/giới hạn và cache phù hợp. Test điều chỉnh điểm/ban hành chế tài/thu hồi với rollback, nhật ký và phiên kháng nghị.
8. Xác thực chính sách pháp lý, chế tài và giữ tiền với đơn vị có chuyên môn; tuyệt đối không có xử phạt tự động tịch thu ví.
9. Chỉ triển khai nếu đã nghiệm thu staging/được phê duyệt riêng. **Bàn giao này không thực hiện production deployment.**

## 5. An toàn bản ZIP

ZIP V4.4 được tạo từ thư mục dự án, loại trừ `.env`, `node_modules`, `.git`, `.next`, TypeScript build cache và file log. Gồm mã nguồn, `package.json`, `package-lock.json`, `.env.example`, script migration V4.3 (không được tự động chạy) và các báo cáo phiên bản. Kiểm tra SHA-256 bằng tệp đính kèm.

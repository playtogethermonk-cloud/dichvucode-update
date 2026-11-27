# Bảng kiểm 29 chức năng SMMPANEL2 → VNHOST V4.5.4 (P28 · aftercare QA)

**Ngày:** 2026-11-22. Chỉ đánh dấu “hoàn thành” khi nghiệp vụ chạy đủ và đã nghiệm thu kiểm thử tích hợp, không chỉ khi file mã nguồn xuất hiện.

## P28 — 29/29 đã có mã một phần, 0/29 được nghiệm thu đầy đủ

**C07 (hủy đơn và Refill):** Đã bổ sung QA `smm_aftercare_qa_attempts` duy nhất cho mỗi (đơn, loại yêu cầu), bộ kiểm tra phản hồi `cancel/refill` và kịch bản giả lập trên replica set staging. ACK NCC chỉ nghĩa là **đã nhận yêu cầu**, không làm thay đổi đơn, hoàn tiền hay tự gọi NCC. `UNKNOWN` không tự gửi lại. Bộ test 195/195 SMM và 175/175 Marketplace đạt; **chưa chạy MongoDB staging hoặc NCC thật**. Xem `docs/SMM_IMPLEMENTATION_PHASE28_PROGRESS.md`.

**Số lượng P28:** 29/29 có mã nền, **0/29 đã nghiệm thu toàn phần**, **29 mục còn phải hoàn thiện/nghiệm thu**, 0 mục chưa bắt đầu. Không được suy diễn P28 là đã có cancel/refill production.

## P27 — 29/29 có mã một phần, 0/29 nghiệm thu toàn phần

**C05/C06:** Bổ sung trạng thái worker QA `PENDING→CLAIMED→DONE/REVIEW_REQUIRED`, claim nguyên tử theo `workerClaimToken`, đối chiếu khoản giữ trước khi nhận xử lý, cách ly claim treo sau 10 phút thành `UNKNOWN_UPSTREAM` mà không tự gửi lại hoặc tự quyết toán. Worker chỉ xử lý phản hồi **NCC giả lập**, không có HTTP/cron/route gửi NCC. Trạng thái QA `UNKNOWN` phải được hai admin duyệt trước khi quyết toán. Bộ kiểm thử SMM 186/186 và Marketplace 175/175 đạt; **staging MongoDB vẫn chưa chạy**, typecheck/build toàn dự án chưa thành công vì thiếu dependencies. Xem `docs/SMM_IMPLEMENTATION_PHASE27_PROGRESS.md`.

**Tổng sau P27:** 29 chức năng có mã nền/một phần; **0 đã nghiệm thu đầy đủ**; **29 còn phải hoàn thiện/nghiệm thu**; 0 chưa bắt đầu lập trình. Mốc P27 không biến một chức năng một phần thành hoàn thành production.

## P26 — Chưa thay đổi số lượng hoàn thành

**C05/C06:** Đã bổ sung mã kiểm thử cạnh tranh giữ tiền, idempotency key và phê duyệt UNKNOWN đồng thời, cùng failpoint chủ động abort sau ba ghi dữ liệu trong MongoDB transaction. Kịch bản có thể chạy với replica set staging riêng qua `smm:smoke:race:staging`, nhưng **chưa chạy DB thật**. Bộ test logic/tĩnh mới đạt; NCC production vẫn khóa.

**Trạng thái hiện tại:** 29/29 đã có mã một phần, **0/29 nghiệm thu đầy đủ**, 29/29 còn phải hoàn thiện hoặc nghiệm thu.

| Phân loại | Số mục | Ý nghĩa |
|---|---:|---|
| **Đã có mã nền / triển khai một phần** | **29/29** | Toàn bộ 29 mục có dấu vết triển khai trong mã; không có nghĩa là đã chạy production |
| **Chưa bắt đầu lập trình** | **0/29** | Toàn bộ 29 mục có mã nền từ P21 |
| **Đã nghiệm thu đầy đủ** | **0/29** | Thiếu typecheck/build toàn dự án, kiểm thử MongoDB/NCC và nghiệm thu bảo mật |
| **Còn phải hoàn thiện/nghiệm thu** | **29/29** | Chức năng một phần vẫn cần kiểm thử và hoàn thiện nghiệp vụ |

## Bổ sung P25 (không thay đổi số mục nghiệm thu)

**C05/C06**: Thêm smoke test tích hợp có thể chạy trên replica set staging thật: giữ tiền → `UNKNOWN_UPSTREAM` tổng hợp → Admin A đề xuất → Admin B duyệt chính xác bằng chứng → quyết toán nguyên tử → kiểm toán sổ. Bài test chặn tự duyệt, đổi quyết định và lặp phê duyệt. **Chưa thực thi được trên MongoDB staging**; không có lời gọi NCC thật; `checkout` production vẫn tắt.

**Đếm toàn bộ tại P25:** 29/29 có mã một phần, **0/29 nghiệm thu đầy đủ**, 29/29 còn cần hoàn thiện/nghiệm thu.

**Bốn đợt 11 mục đã bắt đầu đủ:** P18 (C10, A09, X03), P19 (X04, A12, A10), P20 (X05, X06, X07), P21 (A11, X08).

## Thay đổi P24 (không thay đổi số mục đã nghiệm thu)

**C05/C06:** Thêm bộ phân loại kết quả `add` của SMMv2: chỉ phản hồi có `order` hợp lệ, không có `error` mới được hiểu là `ACCEPTED`; mọi timeout, lỗi mạng, phản hồi không rõ hoặc `{error}` đều thành `UNKNOWN` và **không bao giờ tự retry**.

Thêm service QA nối phản hồi **giả lập** tới sổ dispatch một lần và lệnh smoke staging `smm:smoke:staging` (bật đặc biệt, yêu cầu MongoDB replica set và test user/service riêng). Smoke kiểm tra idempotency, giữ/ghi nợ/hoàn tiền giả lập và ledger, không kết nối NCC thật. **Chưa chạy được staging smoke** do chưa có database/dependencies.

**Đếm toàn bộ:** 29/29 có mã một phần; 0/29 đã nghiệm thu tích hợp; 29/29 còn cần hoàn thiện/nghiệm thu.

## Thay đổi P23

**C05/C06:** Bổ sung kiểm toán QA cho `SUBMITTING`, `UNKNOWN_UPSTREAM`, `REJECTED`, `PARTIAL`, kết quả duyệt 2 admin, tiền giữ và sổ giao dịch; có lệnh audit chỉ đọc trên MongoDB staging. **Chưa chạy staging và chưa đủ điều kiện nghiệm thu production**.

## Tổng kết thay đổi P22 (giữ nguyên)

**C02:** Quản trị có nút "Xem trước đồng bộ" và "Xác nhận đồng bộ". Nếu nhà cung cấp trả danh mục thiếu hơn 10% so với dịch vụ hiện tại, server từ chối đồng bộ; không áp dụng trạng thái ngừng cung cấp hàng loạt từ phản hồi nghi vấn. Có thêm fencing lease token và bộ test offline. Chưa hỗ trợ phê duyệt thay đổi danh mục lớn theo quy trình đặc biệt; chưa chạy thử với NCC/MongoDB thật.

**Tổng trạng thái tại P24:** 29/29 có mã nền, 0/29 được nghiệm thu đầy đủ, 29/29 còn phải hoàn thiện và nghiệm thu.

## Trạng thái 29 chức năng sau P23

| Mã | Nội dung | Trạng thái | Dấu vết / phần chưa hoàn thiện |
|---|---|---|---|
| C01 | NCC SMMv2 | Một phần | `src/services/smm/provider-client.ts`; `src/models/smm-provider.model.ts` | Staging NCC, quản lý secret/khóa trong triển khai thực |
| C02 | Đồng bộ danh mục và dịch vụ | Một phần | `src/services/smm/catalog.service.ts`; `src/lib/smm/catalog-snapshot.ts` | P22: preview chênh lệch và chặn rơi >10%, lease token chống race; vẫn cần nghiệm thu MongoDB và xử lý đồng bộ lỗi một phần |
| C03 | Giá và lợi nhuận | Một phần | `src/services/smm/pricing.service.ts`; `src/lib/smm/core.ts` | Snapshot ở giao dịch mua thật, đối chiếu chi phí |
| C04 | Giao diện đặt đơn SMM | Một phần | `src/app/smm/page.tsx` | Mẫu đơn động và checkout thật chưa mở |
| C05 | Thanh toán ví VNHOST | Một phần | `src/services/smm/staging-finance.service.ts`; `smm-wallet-operation.model.ts`; `dispatch-worker-qa.service.ts` | P27: worker chỉ mô phỏng NCC, claim một lần và cách ly timeout; thiếu checkout production và DB transaction staging |
| C06 | Trạng thái và hoàn tiền | Một phần | `src/services/smm/reconciliation.service.ts`; `status-scheduler.service.ts` | Chưa hoàn tiền tự động production, chưa tích hợp NCC đầu-cuối |
| C07 | Hủy đơn và Refill | Một phần | `src/services/smm/aftercare.service.ts`; `src/services/smm/aftercare-qa.service.ts` | P28 thêm giao thức nhận ACK và sổ QA duy nhất; vẫn chưa gọi cancel/refill NCC |
| C08 | Quản trị đơn SMM | Một phần | `src/trpc/routers/admin-smm.router.ts`; `src/app/adminPanel/smm/` | Thiếu workflow admin đầy đủ và RBAC riêng |
| C09 | API SMMv2 khách/đại lý | Một phần | `src/app/api/v2/route.ts`; `src/services/smm/api-key.service.ts` | Chỉ đọc; chưa có `add/cancel/refill` thực |
| C10 | Báo cáo lợi nhuận, doanh thu | Một phần | `src/lib/smm/report.ts`; `src/services/smm/report.service.ts`; `/adminPanel/smm/reports` | Có báo cáo QA/production riêng, doanh thu sổ ví, giá vốn ước tính; chưa có chi phí NCC thực và chưa kiểm thử database |
| A01 | Đặt lịch chạy đơn | Một phần | `src/services/smm/batch-preview.service.ts` | Mới xem trước, chưa có scheduler chạy thật |
| A02 | Dripfeed | Một phần | `src/services/smm/batch-preview.service.ts` | Mới xem trước, thiếu batch worker/settlement |
| A03 | Nhiều link / bulk | Một phần | `/smm/plan` | Chưa tạo nhiều đơn hoặc giữ ngân sách production |
| A04 | AI hỗ trợ tạo bình luận | Một phần | `src/services/smm/assistant.service.ts`; `/smm/assistant` | Đã có bản nháp 1–5 câu; chưa kiểm thử provider AI staging / kiểm duyệt thực |
| A05 | Giá VIP/CTV/đại lý | Một phần | `src/models/smm-customer-tier.model.ts`; `pricing.service.ts` | Chưa kiểm chứng checkout, chống biến đổi snapshot |
| A06 | AI Chat tư vấn SMM | Một phần | `src/lib/smm/ai-assistant.ts`; `/smm/assistant` | Đọc catalog công khai, chưa test AI provider thực / chính xác dữ liệu |
| A07 | Email/Telegram đơn SMM | Một phần | `src/services/smm/notification.service.ts` | Chưa nối sự kiện production/runner gửi thật |
| A08 | Coupon, affiliate, khuyến mãi | Một phần | `src/services/smm/catalog.service.ts` (preview coupon) | Thiếu consume/refund coupon và affiliate khi đơn thật |
| A09 | Ticket quick replies/note/translate | Một phần | `src/models/ticket-admin-tool.model.ts`; `src/components/tickets/AdminTicketHelpers.tsx`; `adminTicket` router | Mẫu, ghi chú nội bộ và dịch bản nháp (opt-in); chưa nghiệm thu MongoDB/AI hoặc RBAC chi tiết |
| A10 | Import SMMPANEL2 chọn lọc | Một phần | `scripts/smm-legacy-sanitize.py`; `scripts/smm-legacy-import-staging.ts`; `smm-legacy-staged-row.model.ts` | Chưa nghiệm thu MongoDB/production; phạm vi QA hoặc SMM riêng |
| A11 | Child Panel | Một phần | `src/models/smm-tenant.model.ts`; `src/services/smm/child-panel.service.ts`; `/smm/child`, `/adminPanel/smm/child` | Mới lưu tenant + nhận diện domain DNS TXT; chưa cấp SSL, định tuyến domain, tenant checkout, phân quyền tenant và xử lý tiền |
| A12 | API quản trị xử lý đơn thủ công | Một phần | `src/app/api/internal/smm/manual-orders/route.ts`; `smm-manual-review-event.model.ts` | Chưa nghiệm thu MongoDB/production; phạm vi QA hoặc SMM riêng |
| X02 | Đa tiền tệ | Một phần | `src/services/smm/currency.service.ts`; `smm-display-rate.model.ts` | Chỉ tỷ giá hiển thị SMM, chưa hỗ trợ toàn site |
| X03 | Đa ngôn ngữ | Một phần | `src/lib/smm/i18n.ts`; `src/components/smm/SmmLocaleProvider.tsx`; `src/app/smm/layout.tsx` | Việt/Anh cho danh mục, batch, AI SMM; chưa phủ toàn bộ VNHOST/admin, SEO/route locale |
| X04 | Phân quyền admin chi tiết | Một phần | `src/services/smm/admin-rbac.service.ts`; `src/app/adminPanel/smm/access` | Chưa nghiệm thu MongoDB/production; phạm vi QA hoặc SMM riêng |
| X05 | Quản lý phiên nâng cao | Một phần | `src/models/auth-browser-session.model.ts`, `src/services/smm/session-control.service.ts`, `/smm/sessions` | Registry opt-in, cấp/thu hồi token theo thiết bị; chưa chạy DB, chưa ngắt Socket.IO đã kết nối, thiếu step-up và rollout production |
| X06 | Menu/theme động | Một phần | `src/lib/smm/menu.ts`, `src/services/smm/menu.service.ts`, `/adminPanel/smm/menu`, `SmmNavigation` | Chỉ SMM menu + màu nhấn; chưa cấu hình toàn VNHOST; chưa nghiệm thu DB |
| X07 | Dọn log/UTM | Một phần | `src/models/smm-utm-daily.model.ts`, `src/services/smm/utm.service.ts`, `/adminPanel/smm/attribution` | Chỉ thống kê UTM sau consent và TTL 90 ngày; chưa triển khai quy tắc dọn log tạm tổng quát |
| X08 | Admin hỗ trợ phiên khách | Một phần | `src/models/smm-support-grant.model.ts`; `src/services/smm/support-access.service.ts`; `/smm/support`, `/adminPanel/smm/support` | Yêu cầu khách duyệt trước, admin chỉ xem snapshot SMM đã lọc 15 phút; chưa nghiệm thu MongoDB/RBAC staging; không có đăng nhập hộ vào tài khoản khách |

## Cụ thể P21

**A11 Child Panel**: một tenant/owner, `slug` và domain unique, tạo DNS TXT chứng minh quyền kiểm soát, trạng thái `PENDING_DOMAIN` → `VERIFIED`, admin có thể tạm dừng. Chỉ là đăng ký cấu hình và xác minh DNS, không chạy bộ máy cung cấp website, không định tuyến hostname hoặc bán hàng/thu tiền qua child domain. Flag `SMM_CHILD_PANEL_ENABLED=false`.

**X08 Hỗ trợ có ủy quyền**: admin VNHOST có quyền SMM `support.view` gửi yêu cầu ghi rõ lý do; khách chỉ duyệt yêu cầu của chính mình, có quyền từ chối/thu hồi; quyền chỉ xem tồn tại 15 phút. Server chỉ trả `username`, tổng số đơn SMM, ID/trạng thái/thời gian 5 đơn gần nhất. Không có cookie/JWT, email, số dư, link đơn, mật khẩu, quyền đổi tài khoản hay hành động tài chính. Nhật ký yêu cầu/đồng ý nằm trong hồ sơ; mỗi lượt xem ghi riêng, khách thấy 30 lượt xem gần nhất. Flag `SMM_SUPPORT_ACCESS_ENABLED=false`.

**Tương thích P20**: menu lưu từ P20 có 7 mục được nâng cấp thêm `child`/`support` mà không mất thứ tự/trạng thái cũ; 2 mục mới mặc định ẩn. Không sửa module thanh toán và order của VNHOST.

**Kiểm thử còn thiếu**: cần chạy MongoDB replica set staging, kiểm tra unique/TTL index P21, kiểm thử đồng thời approve/revoke/view, DNS TXT thật, typecheck/Next.js build với đủ dependencies và kiểm tra an ninh. A11 đặc biệt vẫn thiếu provisioning DNS/SSL/domain routing, tenant checkout và cách ly giao dịch từng tenant.

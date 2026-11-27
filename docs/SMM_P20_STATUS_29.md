# Bảng kiểm 29 chức năng SMMPANEL2 → VNHOST V4.5.4 (P20 · Đợt 3/4)

**Ngày:** 2026-11-22. Tiêu chí "hoàn thành" đòi hỏi triển khai đầy đủ và kiểm thử staging/production, không chỉ có file mã.

| Trạng thái | Số lượng | Mã chức năng |
|---|---:|---|
| **Đã nghiệm thu đầy đủ** | **0** | — |
| **Có mã một phần** | **27** | C01–C10, A01–A10, A12, X02–X07 |
| **Chưa triển khai** | **2** | A11, X08 |
| **Tổng phạm vi** | **29** | C01–C10, A01–A12, X02–X08 |

Đã bắt đầu **9/11** mục thuộc nhóm 11 chức năng thiếu tại P17 (P18: C10/A09/X03; P19: X04/A12/A10; P20: X05/X06/X07). **2/11** còn chưa bắt đầu. **29/29** còn cần hoàn thiện/kiểm thử để nghiệm thu.

## Danh sách đối chiếu từng chức năng

| Mã | Chức năng | Trạng thái P19 | Dấu vết mã nguồn | Chưa hoàn thành / điều kiện nghiệm thu |
|---|---|---|---|---|
| C01 | NCC SMMv2 | Một phần | `src/services/smm/provider-client.ts`; `src/models/smm-provider.model.ts` | Staging NCC, quản lý secret/khóa trong triển khai thực |
| C02 | Đồng bộ danh mục và dịch vụ | Một phần | `src/services/smm/catalog.service.ts` | Test đồng bộ lỗi/nâng cấp, phân trang/diff và độ tin cậy NCC |
| C03 | Giá và lợi nhuận | Một phần | `src/services/smm/pricing.service.ts`; `src/lib/smm/core.ts` | Snapshot ở giao dịch mua thật, đối chiếu chi phí |
| C04 | Giao diện đặt đơn SMM | Một phần | `src/app/smm/page.tsx` | Mẫu đơn động và checkout thật chưa mở |
| C05 | Thanh toán ví VNHOST | Một phần | `src/services/smm/staging-finance.service.ts`; `smm-wallet-operation.model.ts` | Chỉ QA; thiếu checkout production và DB transaction staging |
| C06 | Trạng thái và hoàn tiền | Một phần | `src/services/smm/reconciliation.service.ts`; `status-scheduler.service.ts` | Chưa hoàn tiền tự động production, chưa tích hợp NCC đầu-cuối |
| C07 | Hủy đơn và Refill | Một phần | `src/services/smm/aftercare.service.ts` | Mới yêu cầu nội bộ, chưa gọi cancel/refill NCC |
| C08 | Quản trị đơn SMM | Một phần | `src/trpc/routers/admin-smm.router.ts`; `src/app/adminPanel/smm/` | Thiếu workflow admin đầy đủ và RBAC riêng |
| C09 | API SMMv2 khách/đại lý | Một phần | `src/app/api/v2/route.ts`; `src/services/smm/api-key.service.ts` | Chỉ đọc; chưa có `add/cancel/refill` thực |
| C10 | Báo cáo lợi nhuận, doanh thu | Một phần **(P18)** | `src/lib/smm/report.ts`; `src/services/smm/report.service.ts`; `/adminPanel/smm/reports` | Có báo cáo QA/production riêng, doanh thu sổ ví, giá vốn ước tính; chưa có chi phí NCC thực và chưa kiểm thử database |
| A01 | Đặt lịch chạy đơn | Một phần | `src/services/smm/batch-preview.service.ts` | Mới xem trước, chưa có scheduler chạy thật |
| A02 | Dripfeed | Một phần | `src/services/smm/batch-preview.service.ts` | Mới xem trước, thiếu batch worker/settlement |
| A03 | Nhiều link / bulk | Một phần | `/smm/plan` | Chưa tạo nhiều đơn hoặc giữ ngân sách production |
| A04 | AI hỗ trợ tạo bình luận | Một phần **(P17)** | `src/services/smm/assistant.service.ts`; `/smm/assistant` | Đã có bản nháp 1–5 câu; chưa kiểm thử provider AI staging / kiểm duyệt thực |
| A05 | Giá VIP/CTV/đại lý | Một phần | `src/models/smm-customer-tier.model.ts`; `pricing.service.ts` | Chưa kiểm chứng checkout, chống biến đổi snapshot |
| A06 | AI Chat tư vấn SMM | Một phần **(P17)** | `src/lib/smm/ai-assistant.ts`; `/smm/assistant` | Đọc catalog công khai, chưa test AI provider thực / chính xác dữ liệu |
| A07 | Email/Telegram đơn SMM | Một phần | `src/services/smm/notification.service.ts` | Chưa nối sự kiện production/runner gửi thật |
| A08 | Coupon, affiliate, khuyến mãi | Một phần | `src/services/smm/catalog.service.ts` (preview coupon) | Thiếu consume/refund coupon và affiliate khi đơn thật |
| A09 | Ticket quick replies/note/translate | Một phần **(P18)** | `src/models/ticket-admin-tool.model.ts`; `src/components/tickets/AdminTicketHelpers.tsx`; `adminTicket` router | Mẫu, ghi chú nội bộ và dịch bản nháp (opt-in); chưa nghiệm thu MongoDB/AI hoặc RBAC chi tiết |
| A10 | Import SMMPANEL2 chọn lọc | Một phần **(P19)** | `scripts/smm-legacy-sanitize.py`; `scripts/smm-legacy-import-staging.ts`; `smm-legacy-staged-row.model.ts` | Chưa nghiệm thu MongoDB/production; phạm vi QA hoặc SMM riêng |
| A11 | Child Panel | Chưa triển khai | Chưa có `SmmTenant` | Provisioning, phân vùng tenant/DNS/SSL |
| A12 | API quản trị xử lý đơn thủ công | Một phần **(P19)** | `src/app/api/internal/smm/manual-orders/route.ts`; `smm-manual-review-event.model.ts` | Chưa nghiệm thu MongoDB/production; phạm vi QA hoặc SMM riêng |
| X02 | Đa tiền tệ | Một phần | `src/services/smm/currency.service.ts`; `smm-display-rate.model.ts` | Chỉ tỷ giá hiển thị SMM, chưa hỗ trợ toàn site |
| X03 | Đa ngôn ngữ | Một phần **(P18)** | `src/lib/smm/i18n.ts`; `src/components/smm/SmmLocaleProvider.tsx`; `src/app/smm/layout.tsx` | Việt/Anh cho danh mục, batch, AI SMM; chưa phủ toàn bộ VNHOST/admin, SEO/route locale |
| X04 | Phân quyền admin chi tiết | Một phần **(P19)** | `src/services/smm/admin-rbac.service.ts`; `src/app/adminPanel/smm/access` | Chưa nghiệm thu MongoDB/production; phạm vi QA hoặc SMM riêng |
| X05 | Quản lý phiên nâng cao | Một phần **(P20)** | `src/models/auth-browser-session.model.ts`, `src/services/smm/session-control.service.ts`, `/smm/sessions` | Registry opt-in, cấp/thu hồi token theo thiết bị; chưa chạy DB, chưa ngắt Socket.IO đã kết nối, thiếu step-up và rollout production |
| X06 | Menu/theme động | Một phần **(P20)** | `src/lib/smm/menu.ts`, `src/services/smm/menu.service.ts`, `/adminPanel/smm/menu`, `SmmNavigation` | Chỉ SMM menu + màu nhấn; chưa cấu hình toàn VNHOST; chưa nghiệm thu DB |
| X07 | Dọn log/UTM | Một phần **(P20)** | `src/models/smm-utm-daily.model.ts`, `src/services/smm/utm.service.ts`, `/adminPanel/smm/attribution` | Chỉ thống kê UTM sau consent và TTL 90 ngày; chưa triển khai quy tắc dọn log tạm tổng quát |
| X08 | Admin hỗ trợ phiên khách | Chưa triển khai | Chưa có ủy quyền phiên hỗ trợ | Chỉ xem, TTL, user consent, audit, chặn thanh toán |

## Nội dung P20

- **X05**: xác thực token có kiểm tra registry tùy chọn ở RSC/tRPC và API người dùng trực tiếp đã rà; đăng nhập mật khẩu/2FA/Passkey/OAuth đăng ký phiên. Khi bật, token cấp trước thời điểm bật sẽ cần đăng nhập lại. Phiên Socket.IO được kiểm tra khi bắt tay, nhưng kết nối đã thiết lập không được tự hủy nếu thu hồi sau đó. Chưa có session step-up, chưa thử DB.
- **X06**: Nav SMM có thứ tự/ẩn hiện cấu hình với allowlist URL, màu nhấn neutral/indigo/teal; chỉ quyền access.manage của admin SMM mới cập nhật. Sidebar VNHOST cũ giữ nguyên.
- **X07**: đếm UTM sau khi nhấn đồng ý, không lưu user ID/IP, tự hết hạn sau 90 ngày bằng TTL index. Không xóa dữ liệu giao dịch. TTL thực tế chưa được kiểm chứng trên staging.

## Nội dung P19

- **X04**: RBAC SMM có quyền và vai trò theo thao tác, nhưng chỉ trên tài khoản đã có `admin=1` và trong admin SMM. Admin cũ chưa gán vai trò vẫn mặc định OWNER. Chưa nghiệm thu DB.
- **A12**: API xem đơn QA và tạo cờ rà soát thủ công, KHÔNG cập nhật đơn production hoặc tiền. Chưa có API xử lý hoàn chỉnh cho đơn thật.
- **A10**: SQL sanitizer allowlist và staging quarantine. Chưa nhập dữ liệu staging thật; chưa đưa vào catalog.

**Đợt 3 P20:** X05/X06/X07 đã có mã một phần. **Đợt 4:** A11/X08 chưa bắt đầu. Các chức năng C05/C06/C07 thực tế vẫn phải tích hợp NCC và nghiệm thu MongoDB trước production.

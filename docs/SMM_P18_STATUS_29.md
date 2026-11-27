# Bảng kiểm 29 chức năng SMMPANEL2 → VNHOST V4.5.4 (P18 · Đợt 1/4)

Ngày kiểm tra: **2026-11-22**. Đối tượng kiểm tra: thư mục mã nguồn `worktree` sau thay đổi P18; 3 hạng mục đầu của 11 hạng mục còn chưa có mã.

## Quy tắc đánh giá

- **Hoàn thành**: đầy đủ nghiệp vụ và giao diện/API liên quan, có thử tích hợp MongoDB + NCC/AI staging, qua `npm ci`, typecheck, production build, test hồi quy và đủ điều kiện nghiệm thu vận hành.
- **Có mã một phần**: có file/màn hình/service thực tế nhưng thiếu ít nhất một luồng nghiệp vụ hoặc kiểm thử nghiệm thu.
- **Chưa triển khai**: chưa có module liên quan đủ đặc trưng trong `worktree`; VNHOST có thể có hạ tầng dùng chung nhưng không đồng nghĩa đã triển khai chức năng đã chọn.

## Kết quả tổng thể

| Trạng thái | Số lượng | Mã chức năng |
|---|---:|---|
| Hoàn thành và nghiệm thu | **0** | — |
| Có mã một phần, chưa hoàn thành | **21** | C01–C10, A01–A09, X02–X03 |
| Chưa triển khai theo phạm vi yêu cầu | **8** | A10–A12, X04–X08 |
| **Tổng** | **29** | C01–C10, A01–A12, X02–X08 |

**Còn cần hoàn thành và nghiệm thu: 29/29** theo chuẩn nghiệm thu. Không nên cộng nhóm “có mã một phần” vào “hoàn thành”.

## Danh sách đối chiếu từng chức năng

| Mã | Chức năng | Trạng thái P18 | Dấu vết mã nguồn | Chưa hoàn thành / điều kiện nghiệm thu |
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
| A10 | Import SMMPANEL2 chọn lọc | Chưa triển khai | Chưa có importer staging | Dry-run/mapping/rollback dữ liệu cũ |
| A11 | Child Panel | Chưa triển khai | Chưa có `SmmTenant` | Provisioning, phân vùng tenant/DNS/SSL |
| A12 | API quản trị xử lý đơn thủ công | Chưa triển khai | Chưa có API SMM manual-order | Service account, RBAC, audit, state machine |
| X02 | Đa tiền tệ | Một phần | `src/services/smm/currency.service.ts`; `smm-display-rate.model.ts` | Chỉ tỷ giá hiển thị SMM, chưa hỗ trợ toàn site |
| X03 | Đa ngôn ngữ | Một phần **(P18)** | `src/lib/smm/i18n.ts`; `src/components/smm/SmmLocaleProvider.tsx`; `src/app/smm/layout.tsx` | Việt/Anh cho danh mục, batch, AI SMM; chưa phủ toàn bộ VNHOST/admin, SEO/route locale |
| X04 | Phân quyền admin chi tiết | Chưa triển khai | `adminProcedure` vẫn dùng cờ `admin === 1` | RBAC server-side cho từng hành động |
| X05 | Quản lý phiên nâng cao | Chưa triển khai | VNHOST có JWT/2FA nền | Session registry, thu hồi/step-up bảo mật |
| X06 | Menu/theme động | Chưa triển khai | Có menu cố định VNHOST, chưa có cấu hình runtime | Allowlist route, RBAC, không phá menu cũ |
| X07 | Dọn log/UTM | Chưa triển khai | Chưa có retention+UTM riêng SMM | Dọn dữ liệu tạm không xóa ledger, quyền riêng tư |
| X08 | Admin hỗ trợ phiên khách | Chưa triển khai | Chưa có ủy quyền phiên hỗ trợ | Chỉ xem, TTL, user consent, audit, chặn thanh toán |

## P18 – triển khai đợt 1/4 (3/11 hạng mục mới có mã)

- **C10** — Báo cáo quản trị `/adminPanel/smm/reports` có phân vùng QA/production, khoảng ngày 7/30/90, giới hạn 2.000 đơn; lấy dữ liệu đơn/sổ ví, phát hiện mismatch, theo NCC. Giá vốn, biên lợi nhuận chỉ là **ước tính** cho đơn COMPLETED có snapshot; không phải báo cáo quyết toán NCC. Cờ `SMM_REPORTS_ENABLED=false`.
- **A09** — Mở rộng Ticket chung: mẫu trả lời, ghi chú nội bộ (collection riêng), dịch bản nháp theo yêu cầu chủ động; chỉ Admin truy cập. Hai cờ `TICKET_ADMIN_HELPERS_ENABLED=false`, `TICKET_ADMIN_TRANSLATE_ENABLED=false`; UI không tự gửi nội dung.
- **X03** — Từ điển `vi`/`en` cho 3 màn hình SMM chính; chuyển ngôn ngữ ở `/smm/*`, giữ lựa chọn trong localStorage sau hydration. Không thay đổi ví, API, auth, SEO/đường dẫn VNHOST.
- Thử nghiệm logic/tĩnh P18: **101/101 SMM**, **175/175 Marketplace**, parser Marketplace **1.072 file 0 lỗi** (không phải TypeScript typecheck đầy đủ), và 4 module thuần được kiểm tra bằng `tsc --noEmit`.
- **Phân loại P18**: nghiệm thu 0/29; có mã một phần 21/29; chưa có mã 8/29. Phần 3 mục P18 chưa nghiệm thu MongoDB/provider/build/production.

### Lịch 3 đợt tiếp theo

| Đợt | Mục | Ghi chú |
|---|---|---|
| 2 | X04, A12, A10 | RBAC trước khi mở API xử lý đơn và import thử dữ liệu |
| 3 | X05, X06, X07 | Session, menu/theme, retention và UTM |
| 4 | A11, X08 | Child Panel/tenant, phiên hỗ trợ phải có đồng ý, audit và quyền chặt |

## P17 – bổ sung mới

- Hai công tắc mới mặc định `false`: `SMM_AI_CONSULT_ENABLED` và `SMM_AI_DRAFT_ENABLED`; dùng chung cấu hình và giới hạn AI VNHOST.
- `src/lib/smm/ai-assistant.ts`: giới hạn dữ liệu catalog công khai của người dùng, prompt theo tác vụ, kiểm tra JSON output 1–5 bình luận, loại URL/HTML, chặn bản nháp trùng.
- `src/services/smm/assistant.service.ts`: chỉ đọc; truy vấn catalog của đúng user và gọi mô hình AI qua `runSmmScopedAi` ở `src/services/ai.service.ts`; không có lệnh đặt đơn, ghi ví hay NCC.
- `src/trpc/routers/smm.router.ts`: `aiConsult`/`aiCommentDraft` có `protectedProcedure`, Zod giới hạn, rate-limit.
- `src/app/smm/assistant/page.tsx`: giao diện tư vấn và tạo bản nháp, người dùng phải duyệt trước khi sử dụng; không tự đăng.
- Không cung cấp tên NCC, token, IP, đơn hàng hay số dư cho mô hình AI.

## Kiểm thử và giới hạn

- SMM unit/static: **101/101 đạt P18** (P17 có 91; P18 thêm 10 ca).
- Marketplace unit/static: **175/175 đạt**.
- TypeScript parse P17: **1.062 file**; P18: **1.072 file**, 0 lỗi cú pháp trong kiểm tra nguồn Marketplace.
- Bốn module thuần `core.ts`, `report.ts`, `i18n.ts`, `ticket-admin-tools.ts`: `tsc --noEmit ...` **đạt**. Kiểm tra AI module thuần đã đạt ở P17.
- Đã thử TypeScript toàn dự án (`tsc --noEmit`) nhưng chưa đạt do thiếu `node_modules` (ví dụ `mongoose`, `@types/node`). Chưa chạy `npm run build` production.
- Chưa kiểm thử AI provider thật, MongoDB replica set, NCC staging, giao dịch thực tế, email/Telegram thật và Next.js production.
- AI sử dụng bộ giới hạn lượt gọi RAM theo instance của VNHOST; trước production cần đánh giá giới hạn phân tán (Redis/Mongo) để ngăn vượt ngân sách khi chạy nhiều instance.
- ZIP mã nguồn được loại `.env`, `.env.local`, private keys; `.env.example` chỉ chứa mẫu cờ tắt. Mỗi khi xuất bản phải quét bí mật thực tế của người vận hành một lần nữa.

## Ưu tiên thi công kế tiếp

1. Khôi phục/cài đầy đủ dependencies và chạy build/typecheck toàn dự án trong môi trường staging.
2. Kiểm thử các transaction MongoDB thật trên replica set với xử lý đồng thời, retry, rollback.
3. Hoàn thiện dispatch NCC (không gửi trùng) và đối soát tài chính/review hai người, sau đó cancellation/refill thật.
4. Tích hợp hoàn chỉnh coupon, affiliate, outbox Email/Telegram vào giao dịch thực tế.
5. Tiếp tục A10–A12, X04–X08 theo các đợt 2–4 và nghiệm thu chéo 29 chức năng.

**Không cấu hình production, không thực hiện giao dịch thật trong P17/P18.**

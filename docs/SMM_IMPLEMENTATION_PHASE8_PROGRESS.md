# VNHOST V4.5.4 + SMMPANEL2 — Tiến độ triển khai P8 (trên file thật)

**Ngày:** 2026-11-21  
**Thư mục làm việc:** `/mnt/data/vnhost_smm_implementation/worktree/`  
**Quy tắc:** Không tạo ZIP trung gian. Không triển khai production. Không chỉnh sửa hai ZIP nguồn. SMM mua hàng thật vẫn khóa.

## 1. A05 / C03 — Giá SMM theo hạng STANDARD, VIP, CTV, AGENCY

Đã **lập trình** (chưa nghiệm thu database):

- `src/lib/smm/pricing.ts`: công thức giảm số *basis points* markup cho VIP/CTV/AGENCY. `vipDiscountBps ≤ ctvDiscountBps ≤ agencyDiscountBps`; giá không thấp hơn giá gốc NCC (markup >= 0). Khách chưa được gán hạng SMM mặc định là `STANDARD`.
- `src/models/smm-provider.model.ts`: mở rộng provider với `vipDiscountBps`, `ctvDiscountBps`, `agencyDiscountBps` (mặc định 0), giữ nguyên `markupBps` cũ. Giá của người dùng không được tính từ điểm thưởng/rank VNHOST.
- `src/models/smm-customer-tier.model.ts`: collection `smm_customer_tiers`, `userId` unique, `tier`, `updatedBy`. Không sửa bảng User cũ.
- `src/services/smm/pricing.service.ts`: đọc cấp khách, áp dụng cấu hình NCC, admin gán cấp theo ObjectId VNHOST có kiểm tra tồn tại tài khoản, admin lưu cả ba mức cùng lúc.
- `src/trpc/routers/admin-smm.router.ts`: `customerTiers`, `assignCustomerTier`, `setTierDiscounts` dùng `adminProcedure`, rate limiter, log. `src/app/adminPanel/smm/pricing/page.tsx`: trang cấu hình và gán hạng.
- `src/services/smm/catalog.service.ts`, `src/trpc/routers/smm.router.ts`: danh mục/quote/preview lịch tính giá theo tier của **chính tài khoản đăng nhập**.
- `src/services/smm/read-api.service.ts`, `src/app/api/v2/route.ts`: `action=services` sử dụng tier của **chủ API key**, không cố định giá STANDARD.
- `src/services/smm/batch-test.service.ts`: trong MongoDB transaction thử nghiệm, đọc tier, tính giá, giữ tiền; `SmmBatch` và từng `SmmOrder` lưu snapshot `pricingTier`, `pricingMarkupBps`, `pricingFxVndPerCurrency`, `pricingRatePerThousand`.
- Bổ sung `inputFingerprint` (dựa trên nội dung yêu cầu thay vì giá) cho batch tạo mới, giúp retry đúng `clientIdempotencyKey` nhận lại đơn cũ kể cả sau khi đổi chính sách giá/tỷ giá. Xử lý cạnh tranh unique key bằng truy vấn batch đã commit; batch P7 không có trường này vẫn dùng so sánh fingerprint cũ.

**Chưa đủ tiêu chí hoàn thành A05:** chưa chạy kiểm thử MongoDB với đọc tier trong transaction/cạnh tranh, chưa xác minh xây index thực tế; chưa thực hiện báo cáo doanh thu/lợi nhuận có xác nhận kế toán.

## 2. X02 — Hiển thị giá đa tiền tệ, không thay ví

Đã **lập trình**:

- `src/lib/smm/currency.ts`: quy đổi **VND → USD/EUR/CNY/THB** bằng số nguyên BigInt, tỷ giá thập phân chính xác, làm tròn hai số lẻ; không dùng JavaScript float cho phép chia tiền.
- `src/models/smm-display-rate.model.ts`: `smm_display_rates`, currency unique; tỷ giá nhập thủ công, mặc định tắt; ghi `updatedBy`.
- `src/services/smm/currency.service.ts`, `adminSmm.displayRates`, `adminSmm.setDisplayRate`, `smm.displayRates`: API xem/chỉnh tỷ giá. Chỉ admin được chỉnh; không truy cập trực tiếp ví/balance.
- `/adminPanel/smm/currency`: giao diện nhập tỷ giá có trạng thái bật/tắt; `/smm`, `/smm/plan`: lựa chọn tiền tệ hiển thị. Khi xem kế hoạch, vẫn nêu **ngân sách VND thực tế** cạnh tiền quy đổi.
- Tỷ giá **không phải tỷ giá ngân hàng real-time**; không có nạp/rút/chuyển đổi số dư tiền nước ngoài. Toàn bộ giao dịch ví và ledger vẫn ở VND.

**Chưa đủ tiêu chí hoàn thành X02 toàn diện:** chưa kiểm thử DB, chưa có đa tiền tệ cho màn hình admin/report/Child Panel; chưa nghiệm thu trải nghiệm người dùng.

## 3. Hàng rào giữ nguyên

- `SMM_MODE=disabled` theo mặc định; `checkoutEnabled: false` trong router.
- Adapter NCC **không** cho gọi `add/cancel/refill` thật; API SMMv2 chỉ nhận `services/balance/status`.
- Mọi thao tác giữ tiền/QA chỉ được chạy dưới `NODE_ENV=test|development`, `SMM_MODE=mock`, `SMM_TEST_BATCH_ENABLED=true`, `SMM_TEST_CHECKOUT_ACK=I_ACCEPT_TEST_WALLET_MUTATIONS` và database riêng tên `smm_*_test`.
- Các trang và service Hosting/VPS/Marketplace, ví, Coupon, Affiliate cũ không bị sửa trong pha P8.

## 4. Kiểm thử đã chạy

| Phép kiểm | Kết quả | Giới hạn |
|---|---|---|
| `node --experimental-strip-types --test tests/smm-*.test.mjs` | **43/43 PASS** | Logic và kiểm tra tĩnh; không dùng DB |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** | Test unit/hồi quy có sẵn |
| `node scripts/marketplace-static-smoke.cjs` | PASS | Static smoke |
| `node scripts/marketplace-parse-check.cjs` | **1.039 file TS/TSX, 0 lỗi parse** | Không typecheck |
| `tsc --noEmit --strict --allowImportingTsExtensions ... src/lib/smm/{pricing,currency,core}.ts` | PASS | Chỉ module thuần |
| `npm run typecheck` / `npm run build` | **Chưa xác minh** | Thiếu `node_modules`, không có dependency toàn dự án |
| MongoDB replica set + NCC staging | **Chưa kiểm thử** | Chưa có môi trường kiểm chứng |

## 5. Index và điều kiện vận hành

`scripts/smm-db-preflight.ts` được thêm hai yêu cầu index unique:

- `smm_customer_tiers`: `{userId:1}` unique.
- `smm_display_rates`: `{currency:1}` unique.

Script chỉ đọc để đối chiếu index; không tự tạo index; cần migration riêng có backup, chỉ trên staging trước khi bật tính năng. Các đường thay đổi giá đều có log, nhưng **chưa đánh giá an toàn cạnh tranh ở DB thật**.

## 6. Tiếp theo theo kế hoạch 29 mục

Các phần chưa hoàn thành gồm worker gửi NCC, đối soát `UNKNOWN_UPSTREAM`, hoàn tiền live an toàn, hủy/refill NCC thực, API ghi chuẩn SMMv2, coupon+affiliate SMM, thông báo Telegram/email, AI, Child Panel, phân quyền Admin, quản lý phiên, i18n toàn hệ thống, menu/theme và retention/UTM. Bước phải ưu tiên trước live: **cài dependencies, typecheck, build, test MongoDB replica-set cô lập, xác thực unique indexes và kiểm thử lỗi timeout/race**.

**Trạng thái:** P8 chỉ là tiến độ lập trình cho A05 và một phần X02; không được đánh dấu 29/29 hay đủ điều kiện ZIP tổng hợp/production.

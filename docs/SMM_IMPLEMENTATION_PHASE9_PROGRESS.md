# VNHOST V4.5.4 + SMMPANEL2 — Giai đoạn P9 (theo mã nguồn đang tồn tại)

**Ngày:** 2026-11-21  
**Mã nguồn:** `/mnt/data/vnhost_smm_implementation/worktree/`  
**Phạm vi chốt:** C01–C10, A01–A12, X02–X08; không có X01.  
**Quy tắc:** Không tạo ZIP mới trước nghiệm thu 29/29, không chỉnh sửa 2 ZIP nguồn hoặc production.

## 1. Điểm bất thường cần ghi nhận

Ở đầu lượt này `worktree` chỉ chứa tài liệu báo cáo của giai đoạn P2–P8, không còn toàn bộ mã nguồn của các giai đoạn đó. Tôi đã **khôi phục đúng 1.851 entry từ `VNHOST_V454_SMM_PHASE1_SAFE_SOURCE.zip`** vào `worktree`. Toàn bộ nội dung P2–P8 được mô tả trong báo cáo cũ nhưng không có file kèm theo **không được tính là đã triển khai hoặc nghiệm thu**. Mốc code mới **P9 = P0/P1 + những thay đổi dưới đây**, không phải tiếp nối đầy đủ P8.

Để tránh lặp lại thất thoát mã nguồn, đã tạo file văn bản `docs/SMM_PHASE9_SOURCE_CHANGES.patch` chứa diff **23 đường dẫn** so với P0/P1. `git apply --check` trên bản P0/P1 độc lập thành công. Đây không phải ZIP hay source hoàn chỉnh.

## 2. A08 — Coupon SMM trên hạ tầng Coupon VNHOST (mới chỉ preview)

- Bổ sung scope `smm` trong `Coupon` schema, `COUPON_SCOPES` và giao diện quản trị Coupon hiện có tại `/adminPanel/coupons`.
- Tạo luật kiểm tra phạm vi trong `src/lib/smm/coupon-scope.ts`: **mã `all` cũ, scope trống hoặc scope ngành khác không được dùng cho SMM**. Mã `smm` không áp dụng cho Hosting/VPS/Mã nguồn/Website/Tên miền/Cronjob/Logo. Phần khác vẫn giữ logic `all` cũ.
- Bổ sung trường tùy chọn `couponCode` khi gọi `smm.quote`. Chỉ khách đăng nhập mới có thể gọi; có rate limit. Sử dụng `validateCouponForUser` dùng chung để kiểm tra mã và tính giảm nhưng **không ghi `CouponUsed`, không tăng lượt `used`, không trừ/giữ tiền**.
- Trang `/smm` có ô nhập mã, hiển thị giá gốc / số giảm / giá dự kiến. Nút mua vẫn bị khóa.
- **Chưa hoàn thành A08:** chưa có commit/rollback coupon với checkout và ví, chưa gắn affiliate SMM; cần MongoDB transaction và nghiệm thu trước khi bật.

## 3. A05/C03 — Giá STANDARD/VIP/CTV/AGENCY (đã có code, chưa nghiệm thu DB)

- `src/lib/smm/pricing.ts`: hàm tính giảm **chỉ trên markup**, không thấp hơn giá vốn NCC; kiểm tra mức giảm tăng dần theo VIP ≤ CTV ≤ AGENCY.
- Mở rộng `smm_providers` bằng ba giá trị giảm markup (mặc định 0); model mới `smm_customer_tiers` có unique `{userId:1}`, tách khỏi hạng/rewards VNHOST.
- Các API quản trị `adminSmm.setTierDiscounts` và `adminSmm.assignCustomerTier` dùng `adminProcedure`, rate limit, audit log; có trang `/adminPanel/smm/pricing`.
- `smm.catalog` và `smm.quote` đọc cùng tier của **khách đã xác thực**; báo giá có `pricingTier`. Giá danh mục cho mỗi user thay theo tier.
- **Chưa hoàn thành A05:** chưa test/đặt index DB thật, chưa chụp snapshot giá vào giao dịch đơn (P1 chưa có checkout), chưa xác minh giao dịch cạnh tranh khi admin đổi tier/markup.

## 4. X02 — Chuyển đổi tiền tệ HIỂN THỊ (không thanh toán ngoại tệ)

- `src/lib/smm/currency.ts`: quy đổi số nguyên VND sang các đơn vị nhỏ của USD/EUR/CNY/THB bằng `BigInt`, làm tròn tới hai số lẻ.
- Model `smm_display_rates`, unique `{currency:1}`, admin nhập tỷ giá và bật/tắt tại `/adminPanel/smm/currency`.
- `smm.displayRates` chỉ trả tỷ giá đã bật; trang khách tùy chọn đồng tiền xem giá tương đương, nhưng luôn hiển thị **VND làm giá thanh toán chính**.
- **Chưa hoàn thành X02 toàn hệ thống:** không có tỷ giá ngân hàng thời gian thực, không thanh toán ngoại tệ, chưa quy đổi ở báo cáo, Child Panel và các màn hình ngành khác.

## 5. Các phần cũ được giữ nguyên

- `SMM_MODE` mặc định `disabled`; checkout và các lệnh `add/cancel/refill` NCC vẫn không có route gửi thật.
- Không sửa `balance.service.ts`, không chuyển tiền, không chuyển đổi số dư VNHOST, không tạo worker gửi NCC.
- Phạm vi mới `smm` có quy tắc cách ly mã giảm giá; mã `all` cũ vẫn áp dụng các ngành hiện có theo logic hiện tại.
- Thêm liên kết từ `/adminPanel/smm` tới trang giá, tỷ giá và Coupon chung.
- Bổ sung `.env.example` đã xóa trắng toàn bộ giá trị nhạy cảm; chỉ để cờ mặc định an toàn `MARKETPLACE_ENABLE_LIVE_API_PURCHASES=false`, `SMM_MODE=disabled`, `SMM_CHECKOUT_ENABLED=false`. Không có `.env` thật trong bản làm việc.

## 6. Kiểm thử đã chạy trên file thật

| Kiểm tra | Kết quả | Giới hạn |
|---|---|---|
| `node --experimental-strip-types --test tests/smm-*.test.mjs` | **23/23 PASS** | Kiểm thử thuần và tĩnh, không dùng DB |
| `node --test tests/marketplace-*.test.mjs` | **175/175 PASS** | Hồi quy logic Marketplace |
| `node scripts/marketplace-static-smoke.cjs` | **PASS** | Kiểm tra nguồn theo mẫu |
| `node scripts/marketplace-parse-check.cjs` | **1.016 file TS/TSX, 0 lỗi parse** | Không phải typecheck |
| `tsc --noEmit ... src/lib/smm/{coupon-scope,pricing,currency,core}.ts` | **PASS** | Chỉ các module thuần |
| Patch plain text đối chiếu P0/P1 | **`git apply --check` PASS** | Không thay được `npm run build` |
| `npm run typecheck`, `npm run build` | **Chưa kiểm chứng** | `node_modules` không có trong bộ nguồn; không cài dependency |
| MongoDB replica set, NCC thật/staging | **Chưa kiểm chứng** | Không được bật tài chính và NCC live |

## 7. Việc tiếp theo theo đúng 29 chức năng

1. **P0 / C05–C07 / C09:** kiểm thử giao dịch ví MongoDB replica-set thử nghiệm, bất biến sổ tiền, worker NCC với idempotency và trạng thái không rõ, hủy/refill/partial đúng một lần, REST API ghi có scopes.
2. **A01–A03:** đặt lịch, Dripfeed, Bulk thực (có sổ tiền và worker), không chỉ preview.
3. **A08:** tích hợp coupon vào transaction checkout, xử lý phục hồi lượt và affiliate.
4. **A04, A06, A07, A09, A10–A12:** AI, Email/Telegram, hỗ trợ Ticket, import an toàn, Child Panel, admin manual API.
5. **X03–X08:** i18n đầy đủ, RBAC, session, menu/theme, retention/UTM, hỗ trợ phiên khách.
6. Build/typecheck toàn dự án; E2E, staging và regression tiền/tài khoản/Hosting/VPS/Marketplace trước khi đánh dấu đủ 29/29.

**Chưa đạt 100%, chưa tạo ZIP và chưa triển khai production.**

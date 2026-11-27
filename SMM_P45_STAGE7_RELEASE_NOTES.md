# VNHOST V4.5.4 + SMMPANEL2 — P45 bước 7

**Trạng thái: SOURCE TRIỂN KHAI / CHƯA NGHIỆM THU PRODUCTION.**

Bản cập nhật tích lũy trên P45.6. Gói ZIP có sẵn `.env` cấu hình (chỉ placeholder, không chứa secret thật). Không tự bật dịch vụ giả; luồng live vẫn cần NCC/DB/worker secrets được thiết lập thực tế.

## Phần triển khai

- Mới: `src/models/smm-api-spend-window.model.ts` — quota theo user và UTC day, unique index, không xóa bộ đếm khi hoàn tiền.
- Sửa: `src/lib/smm/api-v2-live.ts` — kiểm tra/chuẩn hóa quota mỗi ngày, HTTP 409 khi vượt.
- Sửa: `src/app/api/v2/route.ts` — truyền quota cho `reserveLiveSmmOrder` đối với API `add` có scope.
- Sửa: `src/services/smm/live-checkout.service.ts` — quota tăng trong cùng transaction tiền/order/outbox; bắt buộc unique index NCC và chỉ gửi mã dịch vụ NCC không đổi so với snapshot.
- Sửa: `scripts/smm-p45-create-live-indexes.ts` — migration explicit cho unique index quota ngày.
- Mới: `scripts/smm-p45-wallet-interop-ci.ts` — thực hiện giao dịch giữ tiền production code với **ví giả** và tranh chấp với `deductCredit` VNHOST trên `rs0` cục bộ; không gọi NCC.
- Sửa: `.github/workflows/smm-p37-ephemeral-replica-set.yml`, `package.json` — nối bài kiểm thử DB riêng vào CI; không tự chạy trên DB production.
- Mới: `tests/smm-p45-wallet-interop.test.mjs` và tài liệu `docs/SMM_P45_STAGE7_WALLET_RACE_AND_API_QUOTA.md`.
- `.env`, `.env.example`: thêm `SMM_V2_MAX_DAILY_VND=5000000`.

## Đã kiểm tra tại môi trường tạo gói

- `npm run test:smm:offline`: **398/398 PASS**.
- `npm run test:marketplace`: **175/175 PASS**.
- `node scripts/repo-upload-preflight.mjs` trên source không chứa `.env`: kiểm tra sẽ ghi trong manifest.
- TypeScript syntax scan: **0 lỗi parse**; đây **không phải** typecheck đầy đủ.

## Chưa được kiểm tra

- Test MongoDB rs0 thực cho P45.7, toàn bộ TypeScript typecheck và Next.js `build` production ở commit P45.7; mã P45 chưa được nhập vào GitHub để CI chạy.
- HTTP NCC thật và kiểm thử end-to-end tiền thật; ví dịch vụ khác nhau; tất cả 29 chức năng chưa có biên bản nghiệm thu.
- Dependencies NPM tồn tại lỗ hổng đã phát hiện ở P44; phải audit lại và xử lý trước production sign-off.

**Tổng nghiệm thu production: 0/29 chức năng.** Bản phát hành chỉ dùng để kiểm thử/triển khai có kiểm soát, không phải chứng chỉ an toàn tài chính.

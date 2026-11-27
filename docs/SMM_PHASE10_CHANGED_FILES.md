# Các file mới / sửa tại P10

**Mốc đối chiếu:** P0/P1 + patch P9 (đã xác minh). Bản vá cộng dồn trong `SMM_PHASE10_CUMULATIVE_SOURCE_CHANGES.patch` có 11 file sửa và 26 file thêm so với P1.

## Thêm trong P10
- `src/lib/smm/batch-plan.ts`
- `src/lib/smm/api-contract.ts`
- `src/services/smm/batch-preview.service.ts`
- `src/services/smm/api-key.service.ts`
- `src/models/smm-api-key.model.ts`
- `src/models/smm-api-rate-window.model.ts`
- `src/app/smm/plan/page.tsx`
- `src/app/smm/api/page.tsx`
- `src/app/api/v2/route.ts`
- `scripts/smm-db-preflight.ts`
- `tests/smm-batch-plan.test.mjs`
- `tests/smm-api-contract.test.mjs`
- `tests/smm-api-readonly-static.test.mjs`

## Sửa trong P10
- `src/trpc/routers/smm.router.ts`: preview, key rotation/revoke, flags, audit.
- `src/app/smm/page.tsx`: đường dẫn tới trang kế hoạch và API.
- `.env.example`: cờ API readonly mặc định tắt, trusted proxy header trống.
- `tests/smm-static.test.mjs`: cho phép mutation *chỉ* cấp/thu hồi khóa, vẫn cấm checkout.
- `tests/smm-coupon-scope.test.mjs`: bảo đảm không có mutation đặt đơn/hoàn tiền, không loại bỏ kiểm soát scope.

## Lưu ý
Không sửa tài chính VNHOST, không sửa `/api/agency/*`, không thay hai ZIP đầu vào, không tạo ZIP đầu ra. Báo cáo P2–P8 còn lưu nhưng không có đủ mã để coi là đã triển khai.

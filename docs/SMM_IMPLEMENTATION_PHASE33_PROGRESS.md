# VNHOST V4.5.4 + SMMPANEL2 – P33: Fence xử lý NCC QA và bằng chứng quyết toán ví

**Ngày:** 2026-11-22. **Nguồn:** ZIP P32 kiểm tra trực tiếp và đối chiếu byte-to-byte. **Phạm vi:** C05/C06 (staging QA). Không mở checkout production, API ghi NCC, hoặc thêm scheduler.

## Thiếu sót đã xử lý

Trước P33, `qaSimulateSmmDispatchResult` kiểm tra token/phase và khoản giữ khi ghi tiền, nhưng nhánh `idempotent` có thể trả thành công chỉ dựa vào trạng thái đơn/send-intent mà **không kiểm chứng bút toán và chủ ví**. Tình huống `UNKNOWN` lần đầu cũng không đối chiếu đầy đủ sổ tiền/giữ tiền. Khi bản ghi bị mất, nhân đôi hoặc thuộc sai đơn, kết quả đọc lại vẫn có nguy cơ hiển thị đã quyết toán.

## Thay đổi cụ thể

1. `src/lib/smm/dispatch-settlement-fence.ts`: thêm hàm thuần `smmQaDispatchSettlementEvidenceIntact`. Bắt buộc đồng nhất orderId/userId/providerId, UUID token, dấu worker, thời điểm; xác nhận chính xác **một RESERVE**, tất cả journal `APPLIED` và khóa nghiệp vụ đúng; chặn mọi CAPTURE/RELEASE/REFUND đến sớm; khi đọc lại phải có đúng CAPTURE, RELEASE hoặc REFUND theo trạng thái và số tiền (bao gồm PARTIAL và CANCELED).
2. `src/services/smm/dispatch-qa.service.ts`: đọc giới hạn số dòng journal và `User.exists` bên trong **cùng MongoDB transaction** trước mọi ghi tiền hoặc `idempotent return`. Sai lệch thì throw/rollback, không tự chữa dữ liệu. Cho phép đọc lại cùng kết quả UNKNOWN hợp lệ nhưng **không gửi lại** và không quyết toán tự động; UNKNOWN vẫn yêu cầu hai admin khi giải quyết.
3. `scripts/smm-p33-dispatch-evidence-smoke.ts`: kịch bản opt-in MongoDB replica set staging: tạo ba đơn thử `ACCEPTED/REJECTED/UNKNOWN`, so sánh xử lý lần đầu với đọc lại, kiểm toán sổ tiền, hoàn tất một đơn được nhận, hai admin giải quyết UNKNOWN. Không gọi NCC. Lệnh `npm run smm:smoke:dispatch-evidence:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID`. Cần cấu hình tách biệt + cờ `SMM_P33_EVIDENCE_SMOKE_ACK=STAGING_P33_EVIDENCE_OK`; mặc định false.
4. `tests/smm-p33-dispatch-settlement-fence.test.mjs`: 12 ca kiểm thử về chủ đơn/NCC, khoản giữ, trạng thái worker, bút toán sai hoặc trùng, tính idempotent, REFUND và kiểm tra không có API công khai.

## Kiểm thử đã thực hiện

| Hạng mục | Kết quả |
|---|---|
| `npm run test:smm:offline` | **243/243 đạt** |
| `npm run test:marketplace` | **175/175 đạt**; static smoke đạt; parser **1.129 file TS/TSX** không lỗi cú pháp |
| `tsc --noEmit ... src/lib/smm/dispatch-settlement-fence.ts` | **Đạt** cho module thuần |
| MongoDB staging smoke P33 | **Chưa chạy** vì thiếu MongoDB replica set/`node_modules` ở môi trường này |
| Build/typecheck toàn dự án | **Chưa xác nhận**, không có dependencies đầy đủ |
| NCC sandbox và thanh toán production | **Không chạy, vẫn khóa** |

## Trước khi nghiệm thu

- Trên staging riêng, chạy `npm ci`, typecheck và build; kiểm tra unique index, replica set và transaction read/write conflict.
- Chạy smoke P33 với user, service và hai admin QA thật; kiểm tra rollback, CAPTURE/RELEASE/REFUND và lệnh lặp không sửa ví.
- Đối chiếu kết quả NCC sandbox độc lập, kiểm chứng công nợ provider, phương án phục hồi downtime; sau đó đánh giá lộ trình mở checkout theo từng feature flag.

**Tình trạng:** 29/29 có mã một phần; **0/29 đã nghiệm thu đầy đủ**; 29/29 còn phải hoàn thiện/nghiệm thu. Không nên triển khai production.

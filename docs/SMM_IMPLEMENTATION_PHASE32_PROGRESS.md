# VNHOST V4.5.4 + SMMPANEL2 – P32: Khóa quyết toán UNKNOWN và kiểm chứng idempotency

**Ngày:** 2026-11-22. **Nguồn:** ZIP P31 đã xác minh. **Phạm vi:** C05–C06, nghiệp vụ QA staging của hai admin; không tạo API mới, không mở checkout hay gửi NCC.

## Lỗi thực tế đã xử lý

Trước P32, hàm `requireUnknown` kiểm tra đơn đang `UNKNOWN_UPSTREAM` và khoản giữ tiền, nhưng **không đối chiếu quyền sở hữu send-intent** (`orderId`, `userId`, `providerId`), không kiểm tra `workerState` đã vào `REVIEW_REQUIRED`, thời điểm ghi nhận kết quả/worker kết thúc, hoặc có bút toán terminal đã được ghi trước đó. Có thể tiến hành xử lý quyết toán khi chứng cứ chưa đầy đủ. Nhánh duyệt lặp `APPROVED` chỉ nhìn trạng thái đơn, nên không phát hiện một bút toán quyết toán bị mất/sai chủ. Tất cả đều là luồng QA, không phải lỗ hổng production đã khai thác.

## Thay đổi mã

1. Thêm `smmUnknownSettlementEvidenceIntact` trong `src/lib/smm/unknown-review-qa.ts`: bắt buộc đồng nhất order/user/provider của send-intent; UUID v4 có cấu trúc đúng; `UNKNOWN`, `REVIEW_REQUIRED`, `resultRecordedAt` và `workerFinalizedAt` hợp lệ; với worker từng CLAIMED phải có dấu claim và thời điểm hợp lệ; trạng thái poll đang dừng; không có bút toán CAPTURE/RELEASE/REFUND nào từ trước. Nếu có sai lệch sẽ **từ chối quyết toán**.
2. Gọi chính sách này trong `requireUnknown` bên trong `session.withTransaction`, đọc `SmmWalletOperation.countDocuments` trên cùng `session`. Đồng thời bắt buộc số dư `reservedMoney` toàn ví đủ cho khoản giữ, không chỉ tồn tại reservation động.
3. Thêm `smmUnknownPriorSettlementIntact`: nhánh duyệt lại một quyết định `APPROVED` phải xác minh `attempt` đã kết thúc đúng outcome, chủ đơn/NCC khớp, có đúng 1 bút toán CAPTURE hoặc RELEASE, đúng chủ ví/khoá nghiệp vụ/trạng thái/số tiền. REFUND hợp lệ ở giai đoạn sau không được tự động coi là lần duyệt lại.
4. Thêm 9 ca kiểm thử P32, kiểm tra trường hợp hợp lệ, sửa sai chủ sở hữu, worker chưa kết thúc, dấu claim lỗi, bút toán trùng/mất, xác nhận lặp, và bảo đảm mọi route công khai vẫn không gọi service QA này. Không thay đổi lệnh NCC giả lập, không ghi SQL Legacy.

**Tính năng được tăng cường:** C05 và C06 vẫn **có mã một phần, chưa nghiệm thu đầy đủ**. Các thao tác gọi NCC thật vẫn bị khóa; không có HTTP NCC trong service QA.

## Kiểm thử trong môi trường hiện tại

| Kiểm tra | Kết quả |
|---|---|
| `npm run test:smm:offline` | **231/231 PASS** (222 P31 + 9 P32) |
| `npm run test:marketplace` | **175/175 PASS**, static smoke và parser 1.127 TS/TSX, 0 lỗi cú pháp |
| `tsc` module pure `src/lib/smm/unknown-review-qa.ts` | **PASS** |
| MongoDB replica set staging; quyết toán QA bằng 2 admin thật | **CHƯA CHẠY** — thiếu kết nối/dependencies staging |
| Build/typecheck toàn dự án | **CHƯA XÁC NHẬN** — không có `node_modules`; không coi syntax scan là build |

## Phải làm trước nghiệm thu

- `npm ci` trên môi trường staging tách biệt, chạy typecheck/build; xác nhận các model/index và MongoDB transaction rollback.
- Chạy smoke `npm run smm:smoke:unknown:staging -- --execute ...` với hai admin staging; kiểm tra cả kết quả ACCEPTED và REJECTED, nhánh CLAIMED→REVIEW_REQUIRED và duyệt lặp sau hoàn thành.
- Rà độc lập luồng ví VNHOST cùng NCC sandbox; kiểm tra race/rollback và phục hồi sau downtime, không bật checkout production nếu chưa đạt.

**Tổng tiến độ: 29/29 có mã một phần, 0/29 được nghiệm thu hoàn toàn, 29/29 còn phải hoàn thiện hoặc nghiệm thu.**

# VNHOST V4.5.4 + SMM P33 – Staging dispatch settlement evidence fence

- P32 → P33: bảo vệ `qaSimulateSmmDispatchResult` trước xử lý lần đầu và nhánh đọc lại idempotent; phát hiện RESERVE/CAPTURE/RELEASE/REFUND bị thiếu, trùng, sai chủ hoặc sai số tiền.
- Thêm chính sách thuần và 12 kiểm thử, cùng smoke staging opt-in có xác nhận riêng (chưa chạy MongoDB).
- Đã đạt 243/243 SMM, 175/175 Marketplace, parser 1.129 TS/TSX không lỗi cú pháp, pure TypeScript pass.
- Không có mã gọi NCC hoặc thanh toán production mới. `SMM_CHECKOUT_ENABLED=false`, `SMM_DISPATCH_QA_ENABLED=false`, `SMM_P33_EVIDENCE_SMOKE_ACK=false` theo cấu hình mẫu.
- Chưa chứng minh build toàn dự án, transaction MongoDB staging hay NCC sandbox thật. **0/29 đã nghiệm thu.**
- `.env` thật, SQL nhạy cảm, khóa bí mật không đưa vào ZIP.

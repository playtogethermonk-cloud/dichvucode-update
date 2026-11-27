# P17 — VNHOST V4.5.4 + SMMPANEL2 (development source)

- Triển khai một phần **A04** (AI tạo bản nháp bình luận, cần duyệt thủ công) và **A06** (AI tư vấn danh mục SMM công khai theo giá của user).
- Hai cờ mới mặc định tắt: `SMM_AI_DRAFT_ENABLED=false`, `SMM_AI_CONSULT_ENABLED=false`. Dùng chung AI VNHOST và giới hạn AI hiện có.
- Route `/smm/assistant`. Không tự đặt đơn, đăng bình luận, gửi NCC hay trừ tiền.
- **29 chức năng đã chọn**: **0 nghiệm thu hoàn chỉnh; 18 có mã một phần; 11 chưa triển khai** (xem `docs/SMM_P17_STATUS_29.md`).
- SMM unit/static **91/91** đạt; Marketplace unit/static **175/175** đạt; TS/TSX syntax **1.062 file, 0 lỗi**; pure TS helper typecheck đạt.
- **Chưa kiểm thử** MongoDB replica set, AI provider live/staging, NCC staging, build và typecheck đầy đủ. Chưa đủ điều kiện production.
- `.env` và bí mật của người vận hành không được đóng gói; tự thiết lập môi trường thử nghiệm từ `.env.example`.
- Bản ZIP được tạo theo yêu cầu người dùng sau P17, không tuyên bố 29/29 hoàn thành.

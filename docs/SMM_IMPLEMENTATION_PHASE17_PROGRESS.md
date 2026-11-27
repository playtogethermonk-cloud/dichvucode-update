# VNHOST V4.5.4 + SMMPANEL2 — P17

**Ngày:** 2026-11-22. **Nguồn:** worktree P16, tiếp tục trực tiếp không phục hồi mã giả định.

## Phạm vi triển khai

- A04 — AI hỗ trợ soạn 1–5 bản nháp bình luận công khai, phải được duyệt thủ công; không tự đăng.
- A06 — AI tư vấn danh mục dịch vụ SMM đã được công khai, giá đúng theo cấp khách đăng nhập; không bịa giá hoặc tạo đơn.
- Tái sử dụng AI VNHOST, không tạo cấu hình/khóa AI thứ hai.
- Hai công tắc mới tắt mặc định; không ảnh hưởng checkout hoặc NCC.

## File P17 mới/sửa

- **Mới:** `src/lib/smm/ai-assistant.ts`, `src/services/smm/assistant.service.ts`, `src/app/smm/assistant/page.tsx`, `tests/smm-ai-assistant.test.mjs`.
- **Sửa:** `src/services/ai.service.ts`, `src/trpc/routers/smm.router.ts`, `src/app/smm/page.tsx`, `.env.example`.
- **Tài liệu:** `docs/SMM_P17_STATUS_29.md`, báo cáo này.

## Kiểm thử

- 7/7 test AI P17 đạt; SMM 91/91; Marketplace 175/175; TS syntax 1.062 file, 0 lỗi.
- Module helper TS độc lập qua `tsc` thành công.
- Chưa kiểm thử AI provider thật, chưa cài `node_modules` để chạy typecheck/build toàn dự án.
- Rate limit AI hiện là in-memory theo instance của VNHOST; phải rà soát hạn mức tập trung trước khi mở thật trên nhiều instance.

## Tiến độ tổng thể 29 chức năng

- **0/29** được nghiệm thu hoàn chỉnh.
- **18/29** đã có mã một phần (bao gồm A04/A06 mới bổ sung).
- **11/29** chưa triển khai theo phạm vi chọn.
- **29/29** chưa thể đánh dấu hoàn tất đầy đủ.

Danh sách chi tiết từng mã: [`SMM_P17_STATUS_29.md`](SMM_P17_STATUS_29.md).

## Trạng thái triển khai

SMM checkout, dispatch và việc gửi bình luận vẫn không được bật; không gọi NCC hoặc trừ ví production. P17 chỉ chạy kiểm thử logic/tĩnh; ZIP P17 chỉ là bản nguồn phát triển.

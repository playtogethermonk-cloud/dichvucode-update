# P19 — Đợt 2/4: X04, A12, A10

- **X04:** RBAC chi tiết trong admin SMM, vẫn yêu cầu admin=1; gán vai trò trong `/adminPanel/smm/access`.
- **A12:** API review QA-only `/api/internal/smm/manual-orders` dùng Bearer secret, không đổi trạng thái hoặc tài chính.
- **A10:** công cụ xem trước SQL SMMPANEL2, đưa danh mục/dịch vụ vào vùng chờ duyệt MongoDB staging riêng, không import tài khoản/ví/token.
- Kiểm thử: **114/114 SMM**, **175/175 Marketplace**, **3/3 parser SQL**, quét cú pháp **1.083 file**, TypeScript thuần đạt.
- Tiến độ: **0/29 nghiệm thu**, **24/29 có mã một phần**, **5/29 chưa triển khai**. Riêng 11 mục ở P17: 6/11 đã bắt đầu có mã, 5/11 chưa làm.
- Không đưa lên production; mọi API QA/import staging đều tắt mặc định.
- Xem `docs/SMM_IMPLEMENTATION_PHASE19_PROGRESS.md` và `docs/SMM_P19_STATUS_29.md`.

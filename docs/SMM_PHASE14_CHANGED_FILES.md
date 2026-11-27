# P14 — Các file thêm/sửa so với P13

| Loại | Đường dẫn | Mục đích |
|---|---|---|
| Thêm | `src/lib/smm/dispatch-qa.ts` | Bộ quy tắc trạng thái + QA safety gate |
| Thêm | `src/models/smm-dispatch-attempt.model.ts` | Sổ send-intent unique một lần/đơn |
| Thêm | `src/services/smm/dispatch-qa.service.ts` | Transaction prepare/simulate, không gọi NCC |
| Thêm | `scripts/smm-dispatch-qa-preflight.ts` | Kiểm tra DB/index chỉ đọc |
| Thêm | `tests/smm-dispatch-qa.test.mjs` | 7 kiểm thử mới |
| Sửa | `src/services/smm/staging-finance.service.ts` | Export lại preflight staging để service QA dùng chung |
| Sửa | `.env.example` | Công tắc `SMM_DISPATCH_QA_ENABLED=false` |

Không có file public route mới. Không có cấu hình cron tự chạy. Không có ZIP mới.

# P39 – Danh sách thay đổi so với ZIP P38

Các file dưới đây là toàn bộ thay đổi dự kiến so với `VNHOST_V454_SMM_P38_FULL_CI_LEDGER_AUDIT_LATEST_SAFE_SOURCE.zip` (không tính file bản vá và manifest sinh ra sau):

1. `.github/workflows/smm-p37-ephemeral-replica-set.yml` — đổi nhãn workflow, watch cả user/log models.
2. `scripts/smm-p37-ephemeral-ci-integration.ts` — tạo indexes LogBalance trước smoke; đọc nhật ký ví VNHOST; gọi audit P39 trước PASS.
3. `src/lib/smm/ephemeral-ci-balance-log-audit.ts` — helper thuần kiểm chứng lịch sử tiền VNHOST.
4. `tests/smm-p39-ci-balance-log-audit.test.mjs` — 12 ca kiểm thử đúng/sai, bao gồm thiếu/trùng log, sai chủ và số tiền.
5. `docs/SMM_IMPLEMENTATION_PHASE39_PROGRESS.md` — báo cáo kỹ thuật và các giới hạn.
6. `docs/SMM_P39_STATUS_29.md` — bảng 29 tính năng và ghi chú P39.
7. `SMM_P39_RELEASE_NOTES.md` — release notes.
8. `docs/SMM_PHASE39_CHANGED_FILES.md` — danh sách thay đổi này.

`docs/SMM_PHASE39_DELTA_SOURCE_CHANGES.patch` và `docs/SMM_PHASE39_SHA256_MANIFEST.txt` được tạo sau, không tự bao gồm trong bản vá để tránh vòng lặp.

**Tuyệt đối không đưa `.env` thật, private key, SQL dữ liệu khách, hoặc node_modules vào ZIP.**

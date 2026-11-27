# P33 – Các file thay đổi so với P32

- `src/services/smm/dispatch-qa.service.ts` – đối chiếu snapshot journal + ví trước quyết toán/đọc lại.
- `src/lib/smm/dispatch-settlement-fence.ts` – mới, hàm bất biến thuần.
- `tests/smm-p33-dispatch-settlement-fence.test.mjs` – mới, 12 ca.
- `scripts/smm-p33-dispatch-evidence-smoke.ts` – mới, kịch bản integration staging opt-in.
- `package.json` – script `smm:smoke:dispatch-evidence:staging`.
- `.env.example` – cờ smoke P33 mặc định false.
- `docs/SMM_IMPLEMENTATION_PHASE33_PROGRESS.md`, `docs/SMM_P33_STATUS_29.md`, `docs/SMM_P33_CHANGED_FILES.md`, `SMM_P33_RELEASE_NOTES.md` – tài liệu.
- `docs/SMM_PHASE33_DELTA_SOURCE_CHANGES.patch` – bản vá nguồn P32 → P33, tạo và thử áp dụng trên P32 sạch.
- `docs/SMM_PHASE33_SHA256_MANIFEST.txt` – bảng băm nguồn ZIP P33.

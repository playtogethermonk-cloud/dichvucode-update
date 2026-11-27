# P40 – file thay đổi so với ZIP P39

## Mã/cấu hình (bản vá có thể áp dụng)

- `.github/workflows/smm-p37-ephemeral-replica-set.yml` — cập nhật
- `scripts/smm-p37-ephemeral-ci-integration.ts` — cập nhật
- `src/lib/smm/ephemeral-ci-balance-trail.ts` — thêm mới
- `tests/smm-p40-balance-trail.test.mjs` — thêm mới

## Tài liệu và nguồn đóng gói bổ sung

- `SMM_P40_RELEASE_NOTES.md`
- `docs/SMM_IMPLEMENTATION_PHASE40_PROGRESS.md`
- `docs/SMM_P40_STATUS_29.md`
- `docs/SMM_PHASE40_DELTA_SOURCE_CHANGES.patch`
- `docs/SMM_PHASE40_CHANGED_FILES.md`

Toàn bộ file gốc P39 ngoài 2 file cập nhật được giữ nguyên byte-for-byte trong ZIP P40. Bộ mã mới chạy QA-only, không mở NCC writes/checkout production.

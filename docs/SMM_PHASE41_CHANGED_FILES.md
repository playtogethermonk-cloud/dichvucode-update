# P41 – file thay đổi so với ZIP P40

## Mã / workflow / kiểm thử

- `.github/workflows/smm-p37-ephemeral-replica-set.yml` — sửa `npm ci` và thêm cổng tổng hợp 3 job
- `scripts/smm-p37-ephemeral-ci-integration.ts` — thêm kiểm thử âm RAM P38/P39 và receipt schema v2
- `src/lib/smm/ephemeral-ci-receipt.ts` — **mới**, kiểm chứng receipt thuần, không I/O
- `scripts/smm-p41-verify-ci-receipt.mjs` — **mới**, CLI chỉ đọc biên bản GitHub Actions
- `tests/smm-p41-ci-release-gate.test.mjs` — **mới**, 9 kiểm thử có cả CLI thật trong tiến trình con

## Tài liệu mới

- `SMM_P41_RELEASE_NOTES.md`
- `docs/SMM_IMPLEMENTATION_PHASE41_PROGRESS.md`
- `docs/SMM_P41_STATUS_29.md`
- `docs/SMM_PHASE41_CHANGED_FILES.md`
- `docs/SMM_PHASE41_DELTA_SOURCE_CHANGES.patch` (đi kèm)
- `docs/SMM_PHASE41_SHA256_MANIFEST.txt` (đi kèm)

Mọi file còn lại từ P40 giữ nguyên nội dung byte-for-byte. Không bật thanh toán production, không gửi lệnh NCC.

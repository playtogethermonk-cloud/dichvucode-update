# P36 – thay đổi từ P35

- `src/lib/smm/unknown-review-index-fence.ts` — mới (quy tắc index)
- `src/services/smm/unknown-review-qa.service.ts` — sửa (preflight + rollback QA có ACK)
- `scripts/smm-p36-unknown-review-race-rollback-smoke.ts` — mới
- `tests/smm-p36-unknown-review-race.test.mjs` — mới
- `package.json` — thêm lệnh staging smoke
- `.env.example` — thêm cờ P36 mặc định tắt

Tài liệu: `docs/SMM_IMPLEMENTATION_PHASE36_PROGRESS.md`, `docs/SMM_P36_STATUS_29.md`,
`docs/SMM_PHASE36_DELTA_SOURCE_CHANGES.patch`, `docs/SMM_PHASE36_SHA256_MANIFEST.txt`,
`SMM_P36_RELEASE_NOTES.md`.

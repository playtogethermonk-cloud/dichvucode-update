# P29 change list (relative to P28)

**Mã triển khai:**
- `package.json` — thêm `smm:audit:aftercare:staging`.
- `src/lib/smm/aftercare-audit.ts` — bộ kiểm toán hậu mãi QA thuần, chỉ trả mã lỗi.
- `scripts/smm-p29-aftercare-audit.ts` — lệnh chỉ đọc trên MongoDB replica set staging, gate chặt, phân trang, kiểm tra unique indexes.
- `tests/smm-p29-aftercare-audit.test.mjs` — 10 kiểm thử logic và kiểm tra giới hạn bảo mật.

**Tài liệu phát hành:**
- `docs/SMM_IMPLEMENTATION_PHASE29_PROGRESS.md`
- `docs/SMM_P29_STATUS_29.md`
- `docs/SMM_PHASE29_CHANGED_FILES.md`
- `docs/SMM_PHASE29_DELTA_SOURCE_CHANGES.patch`
- `docs/SMM_PHASE29_SHA256_MANIFEST.txt`
- `SMM_P29_RELEASE_NOTES.md`

Không thay `provider-client.ts`, tuyến checkout, wallet/order VNHOST, mã API công khai hoặc bất kỳ secret vận hành.

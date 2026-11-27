# P42 – File thay đổi so với ZIP P41

## Mã, workflow và kiểm thử

- `src/lib/smm/api-contract.ts` — bổ sung parser form SMMv2 đọc, classifier HTTP và chặn `order` nhiều ID
- `src/app/api/v2/route.ts` — đầu vào nghiêm ngặt, chuẩn UTF-8, mã lỗi HTTP và ràng buộc trước DB
- `src/services/smm/api-key.service.ts` — tách lỗi rate-limit unique khỏi lỗi MongoDB khác
- `.github/workflows/smm-p37-ephemeral-replica-set.yml` — PR thay đổi route API v2 cũng chạy CI SMM
- `tests/smm-api-readonly-static.test.mjs` — cập nhật kiểm thử tĩnh parser SMMv2
- `tests/smm-p42-api-v2-boundary.test.mjs` — mới: 10 unit/static tests

## Tài liệu

- `docs/SMM_API_V2_READONLY.md` — đối chiếu lại mô hình khóa và giới hạn từ code P42
- `SMM_P42_RELEASE_NOTES.md`
- `docs/SMM_IMPLEMENTATION_PHASE42_PROGRESS.md`
- `docs/SMM_P42_STATUS_29.md`
- `docs/SMM_PHASE42_CHANGED_FILES.md`
- `docs/SMM_PHASE42_DELTA_SOURCE_CHANGES.patch` — bản diff so với P41
- `docs/SMM_PHASE42_SHA256_MANIFEST.txt` — hash những file thay đổi/mới

Không chỉnh file `.env` production. Các file nguồn khác kế thừa byte-for-byte từ P41.

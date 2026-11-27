# P19 – Danh sách nguồn thay đổi so với P18

## Sửa file hiện hữu

- `.env.example` – thêm các công tắc và tên DB staging, mặc định tắt.
- `src/trpc/routers/admin-smm.router.ts` – phân quyền theo procedure, gán vai trò.
- `src/app/adminPanel/smm/page.tsx` – liên kết quản lý quyền SMM.

## Tạo mới

- `src/lib/smm/admin-rbac.ts`
- `src/models/smm-admin-assignment.model.ts`
- `src/services/smm/admin-rbac.service.ts`
- `src/app/adminPanel/smm/access/page.tsx`
- `src/lib/smm/manual-api.ts`
- `src/models/smm-manual-review-event.model.ts`
- `src/services/smm/manual-api.service.ts`
- `src/app/api/internal/smm/manual-orders/route.ts`
- `src/lib/smm/legacy-import.ts`
- `src/models/smm-legacy-staged-row.model.ts`
- `scripts/smm-legacy-sanitize.py`
- `scripts/smm-legacy-import-staging.ts`
- `tests/smm-p19-rbac.test.mjs`
- `tests/smm-p19-manual-api.test.mjs`
- `tests/smm-p19-legacy.test.mjs`
- `tests/test_smm_legacy_sanitize.py`
- `docs/SMM_IMPLEMENTATION_PHASE19_PROGRESS.md`
- `docs/SMM_P19_STATUS_29.md`
- `docs/SMM_PHASE19_CHANGED_FILES.md`
- `SMM_P19_RELEASE_NOTES.md`

**Tổng:** 3 file sửa, 20 file mới (có tài liệu và bộ test). Chỉ tạo bản vá và ZIP sau khi các tệp này được xác nhận.

# VNHOST V4.5.4 + SMMPANEL2 — P30: Đồng bộ catalog NCC bằng giao dịch nguyên tử

**Ngày:** 2026-11-22. **Nguồn nền đã kiểm tra:** `VNHOST_V454_SMM_P29_AFTERCARE_AUDIT_LATEST_SAFE_SOURCE.zip` (2.116 file). **Phạm vi:** C02 — đồng bộ danh mục, *không thay đổi checkout, số dư, đối soát ví hoặc API ghi NCC*.

## Vấn đề được sửa trong mã thực tế

Ở P29, `adminSyncSmmProvider` lần lượt upsert các category, bulk upsert service, sau đó mới ngừng những service cũ. Nếu một thao tác sau ghi thành công nhưng thao tác tiếp theo lỗi, MongoDB có thể lưu **catalog cập nhật một phần**. P22 đã có ngưỡng chặn xóa trên 10% và lease, nhưng **chưa có rollback nguyên tử**.

P30 đưa **toàn bộ ghi category, service, retirement, `lastSyncedAt` và xác minh khóa sở hữu lease** vào **cùng một MongoDB `session.withTransaction`**:

1. **Fail-closed preflight:** bắt buộc MongoDB replica set, unique index `(providerId, externalName)` trong `smm_categories` và `(providerId, externalId)` trong `smm_services`. Đồng bộ không tự tạo index, không tự chuyển về chế độ ghi nhiều bước nếu index/replica set thiếu.
2. **Fencing lease trong transaction:** tác vụ đầu tiên là cập nhật có điều kiện trên document NCC (`syncLeaseToken` đúng và chưa hết hạn), gia hạn lease trong chính transaction. Một phiên đồng bộ cũ không thể tiếp tục nếu phiên mới đã lấy lease; hai phiên ghi cùng NCC phải tranh chấp cùng document.
3. **Đọc và kiểm lại snapshot trong transaction:** so chênh lệch dịch vụ và chặn nếu số dịch vụ hiện có biến mất >10%; UI preview không cho phép bỏ qua kiểm tra server.
4. **Ghi nguyên tử:** insert/upsert category, `bulkWrite` service (`ordered:true`), sau đó mới retirement theo **`externalId` không có trong snapshot NCC** (không phụ thuộc timestamp có thể trùng millisecond), cập nhật thời điểm thành công trong **cùng session**. Mọi lỗi phát sinh đều rollback, kể cả phần service đã viết trước khi lỗi xảy ra.
5. **Giữ cấu hình do người vận hành kiểm soát:** không ghi đè `visible` của service hiện có; service mới `visible:false`; dữ liệu NCC chỉ ảnh hưởng các thuộc tính danh mục nguồn.
6. **Không mở tác vụ NCC ghi:** `callSmmProvider` vẫn bị giới hạn các action chỉ đọc; P30 chỉ thay cách lưu catalog sau khi đọc NCC.

### Kịch bản tích hợp staging mới (chưa thực thi)

`npm run smm:smoke:catalog:staging -- --execute` dùng **provider giả có `enabled:false`**, endpoint `.invalid` (không gọi NCC), dịch vụ giả tách biệt theo `providerId` ngẫu nhiên và dữ liệu `P30_`:

- Tạo 10 dịch vụ giả; đưa 9 dịch vụ cũ + 1 mới vào bản cập nhật.
- Tiêm lỗi `P30_FORCED_CATALOG_ROLLBACK` **sau bulkWrite trong transaction nhưng trước retirement**; đối chiếu snapshot DB trước/sau, phải giống hệt (category, dịch vụ và `lastSyncedAt`).
- Commit thành công: 1 dịch vụ cũ ngừng khả dụng (10%), service đang hiện vẫn hiện, service mới mặc định ẩn, giá cập nhật.
- Gửi snapshot mất quá 10% dịch vụ: bị chặn và không đổi dữ liệu.
- Dùng lease token sai: bị chặn và không đổi dữ liệu.
- Dọn dữ liệu giả **theo đúng providerId được tạo** trong `finally`. Nếu test bị kill đột ngột, cần người vận hành kiểm tra/dọn riêng dữ liệu fixture tồn dư, không chạy lệnh xóa rộng.

**Cài đặt và xác nhận môi trường tách biệt:**

```bash
npm ci
export NODE_ENV=development
export SMM_MODE=mock
export SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
export SMM_P30_CATALOG_ACK=STAGING_P30_ROLLBACK_IS_OK
export SMM_P30_CATALOG_SMOKE_ACK=STAGING_P30_FIXTURE_WRITES_ARE_OK
# MONGODB_URI lấy từ secret manager, trỏ đến replica set staging RIÊNG, tuyệt đối không đưa vào ZIP.
npm run smm:smoke:catalog:staging -- --execute
```

Lệnh sẽ từ chối nếu database kết nối không đúng tên staging hoặc thiếu xác nhận. Việc tạo index cho collection catalog **chỉ có trong CLI staging sau khi vượt gate**, không có trong API đồng bộ live. Smoke thực tế sẽ có ghi và xóa dữ liệu fixture trên database staging. Không chạy với bất kỳ database production nào.

## Kiểm thử đã thực hiện

| Kiểm thử | Kết quả |
|---|---|
| `npm run test:smm:offline` | **213/213 PASS** (205 P29 + 8 P30) |
| `npm run test:marketplace` | **175/175 PASS**, static smoke PASS |
| `node scripts/marketplace-parse-check.cjs` | **1.127 TS/TSX, 0 parse errors** (không đồng nghĩa build/typecheck) |
| Kiểm tra TypeScript thuần `src/lib/smm/catalog-snapshot.ts` | PASS |
| `npm run typecheck` | **FAIL vì môi trường không có `node_modules`**, thiếu Next/React/Mongoose/@types/node; không có kết luận build |
| P30 smoke trên MongoDB staging | **CHƯA CHẠY** — không có kết nối và dependencies |
| NCC sandbox / production | **CHƯA CHẠY**, tất cả tác vụ NCC ghi còn khóa |

**Lưu ý nghiệm thu:** mã transaction mới cần chạy trong replica set staging thực sự trước khi coi C02 đã hoàn tất. Test tĩnh và helper không xác nhận giao dịch MongoDB đã hoạt động.

## Trạng thái 29 chức năng

- **29/29 có mã nền hoặc đang được triển khai**, **0/29 chưa bắt đầu**, **0/29 được nghiệm thu toàn diện**, **29/29 còn cần hoàn thiện hoặc nghiệm thu**.
- C02 được cải thiện rollback nguyên tử *trên mã*, chưa được công nhận hoàn thành.
- Các điều kiện còn thiếu: dependencies + full build, MongoDB replica set staging, NCC sandbox có xác nhận, smoke ví/supplier/cancel/refill, kiểm tra quyền và bảo mật end-to-end.

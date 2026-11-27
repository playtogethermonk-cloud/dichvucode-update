# VNHOST + SMMPANEL2 P26 — MongoDB QA concurrency and rollback checks

**Ngày:** 2026-11-22. **Nguồn nền:** P25. **Phạm vi:** C05/C06, bổ sung smoke chạy thật trên replica set staging khi có hệ thống thử nghiệm. **Không triển khai checkout hay NCC live.**

## Đã sửa mã nguồn thực tế

| File | Nội dung |
|---|---|
| `src/services/smm/staging-finance.service.ts` | QA fault injection `qaAbortAfterLedgerWrite` khi có ACK staging riêng: lỗi được ném **sau khi** ghi User reservation, SmmOrder, SmmWalletOperation trong cùng transaction; dùng để chứng minh rollback không để lại bút toán hay tiền giữ |
| `scripts/smm-p26-concurrency-rollback-smoke.ts` | 5 kịch bản staging: 2 yêu cầu giữ tiền cùng idempotency key; 2 nội dung khác nhau cùng key; rollback cưỡng bức sau ghi sổ; 2 phê duyệt đồng thời cho quyết định ACCEPTED và REJECTED |
| `tests/smm-p26-concurrency-rollback.test.mjs` | 9 kiểm thử mới về điều kiện khóa, vị trí failpoint, ranh giới API, đối soát ledger và kịch bản race |
| `package.json` | Lệnh `npm run smm:smoke:race:staging` |
| `.env.example` | Hai biến ACK P26 để trống, không lưu thông tin kết nối/khóa mật |

### Các điều kiện bắt buộc để chạy smoke staging GHI DỮ LIỆU

- MongoDB **replica set staging độc lập**, tên DB đúng `SMM_FINANCE_STAGING_DB_NAME` có chuỗi `staging|test|sandbox|qa`; có đủ unique index, dịch vụ Default và nhà cung cấp mock, khách QA có số dư thử nghiệm, hai tài khoản admin VNHOST **khác nhau**.
- Không dùng tài khoản khách, ví hoặc provider production. Không cần NCC API; **không gửi `add/cancel/refill`**.
- Chương trình ghi các đơn, bút toán, tài liệu QA, và **giữ lại** lịch sử để đối chiếu. Không âm thầm xóa dấu vết. Các bài test reserve-race chỉ giải phóng tiền giữ bằng nghiệp vụ QA.
- Yêu cầu đủ công tắc và ACK, có `--execute`. Trước bất kỳ kết nối MongoDB, chương trình kiểm tra ACK và các cờ tĩnh.

```bash
# Thiết lập MONGODB_URI qua secret manager/env ngoài repo.
export NODE_ENV=development
export SMM_MODE=mock
export SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
export SMM_P26_RACE_ACK=STAGING_P26_WRITES_ARE_OK
export SMM_P26_ROLLBACK_PROBE_ACK=STAGING_P26_ROLLBACK_IS_OK
npm run smm:smoke:race:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID
```

**Các kịch bản thực thi:**

1. Đồng thời tạo hai yêu cầu **giống nhau** → đúng 1 order và một khoản giữ; retry trả lại cùng đơn; giải phóng tiền giữ khớp số dư ban đầu.
2. Đồng thời tạo hai yêu cầu **khác link, trùng key** → chỉ một nội dung thắng, nội dung thua không được chuyển thành một đơn khác; không giữ tiền hai lần.
3. QA lỗi cưỡng bức **sau khi đã ghi cả ba thành phần** ví/đơn/sổ → MongoDB transaction bị abort, không còn order/bút toán, không thay số dư.
4. Hai yêu cầu phê duyệt ACCEPTED cùng lúc → một CAPTURE, không quyết toán lặp, sổ khớp, NCC không được gọi.
5. Hai yêu cầu phê duyệt REJECTED cùng lúc → một RELEASE, không quyết toán lặp, sổ khớp, NCC không được gọi.

Các request thua cuộc do cạnh tranh chỉ được phép lỗi thuộc nhóm MongoDB transient/write-conflict/duplicate-key hoặc idempotency conflict; lỗi khác sẽ làm test thất bại. **Chưa xác nhận được tính đúng trên MongoDB thật ở phiên này.**

## Kết quả kiểm thử đã THỰC THI

| Hạng mục | Kết quả |
|---|---|
| `npm run test:smm:offline` | **175/175 đạt** (P25: 166 + 9 test mới) |
| `npm run test:marketplace` | **175/175 đạt**, kèm static smoke |
| Quét cú pháp TypeScript/TSX toàn source | **1.117 file, 0 parse errors** |
| Parse riêng script P26 và finance service | Đạt |
| `npm run typecheck` toàn dự án | **Thất bại**, thiếu `mongoose`, kiểu Node và nhiều dependencies vì chưa có `node_modules` |
| Staging smoke P26 với MongoDB thật | **Chưa chạy** (chưa có kết nối/fixture riêng) |
| `next build` và kiểm thử NCC thật | **Chưa chạy** |

## Các ranh giới bảo mật và tác động

- `qaAbortAfterLedgerWrite` không có trong tRPC, REST, cron, worker; chỉ service QA staging có thể sử dụng và buộc xác nhận `SMM_P26_ROLLBACK_PROBE_ACK` trong `NODE_ENV=development`.
- Các cờ SMM mặc định tắt, `SMM_CHECKOUT_ENABLED=false` và adapter NCC vẫn chỉ hỗ trợ đọc dịch vụ/số dư/trạng thái (không gửi đơn).
- Không thay business flow Hosting/VPS/Marketplace của VNHOST; không đổi dữ liệu production, không triển khai production.
- Nếu stage test thất bại sau một kịch bản đã commit, cần phân tích bút toán/bản ghi QA; không xóa thủ công và không chạy lặp tùy tiện trên môi trường có người dùng khác.

## Trạng thái 29 chức năng và việc còn lại

- **29/29** có mã nền hoặc một phần.
- **0/29** đã nghiệm thu end-to-end.
- **29/29** vẫn cần hoàn thiện hoặc nghiệm thu theo tiêu chuẩn production.
- Tiếp theo: cung cấp môi trường MongoDB replica set staging với fixtures riêng và chạy smoke P24/P25/P26; xử lý lỗi race/rollback nếu có, sau đó tích hợp NCC giả lập qua HTTP staging và hoàn thiện C05/C06/C07. Chỉ sau đó mới xét checkout live.

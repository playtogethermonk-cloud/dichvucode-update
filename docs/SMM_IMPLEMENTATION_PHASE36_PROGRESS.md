# P36 – Chặn duyệt UNKNOWN khi thiếu unique index và thử rollback / race hai Admin

**Nguồn:** `VNHOST_V454_SMM_P35_DUAL_REVIEW_LEDGER_FENCE_LATEST_SAFE_SOURCE.zip`.
**Phạm vi:** QA độc lập trên MongoDB staging. Không mở checkout, không gửi NCC và không thay thế phân quyền VNHOST.

## Thiếu sót đã xác định

- P26 có kiểm thử cạnh tranh khi **một admin B gửi đồng thời hai lần phê duyệt**, chưa kiểm chứng **admin B và admin C khác nhau** cùng xác nhận một đề xuất của admin A.
- P35 đã bảo vệ nhật ký ví bằng transaction, nhưng chưa có **fault injection ngay sau khi ghi đủ ví, bút toán, đơn hàng, send-intent và review**, nên chưa chứng minh rollback tất cả bản ghi khi bước cuối lỗi.
- Preflight riêng của review chỉ xác minh unique index `smm_dispatch_reviews.orderId`; cần chặn cả unique index thật cho `smm_dispatch_attempts.orderId`, `attemptToken` và `smm_wallet_operations.businessKey`. Schema Mongoose không chứng minh index đã tồn tại.

## Các thay đổi trong mã

1. `src/lib/smm/unknown-review-index-fence.ts` (mới): quy tắc thuần kiểm tra unique index thực tế, đúng thứ tự field/chiều tăng, từ chối index `partial`/`sparse` hoặc key phụ. Không tạo hoặc sửa index.
2. `src/services/smm/unknown-review-qa.service.ts` (sửa): `assertUnknownReviewQaGate` đọc 3 danh sách index MongoDB trước mọi giao dịch duyệt. `qaApproveUnknownSmmResolution` nhận cờ lỗi thử nghiệm `qaAbortAfterSettlementWrites` **chỉ khi** `NODE_ENV=development` và `SMM_P36_SETTLEMENT_ROLLBACK_ACK=STAGING_P36_SETTLEMENT_ROLLBACK_IS_OK`, sau khi toàn bộ ghi ví/sổ/đơn/intent/review (trong cùng transaction) thì ném lỗi để xác minh rollback. Không đưa cờ này vào public tRPC/API.
3. `scripts/smm-p36-unknown-review-race-rollback-smoke.ts` (mới): xác nhận môi trường trước khi kết nối; tạo đơn và mô phỏng timeout, đề xuất từ admin A, cố ý rollback lần duyệt của admin B, đối chiếu không có khoản tiền hoặc trạng thái tồn dư. Sau đó cho **hai admin khác nhau B/C duyệt đồng thời**, kiểm tra đúng một người thắng, khoản tiền/LogBalance chỉ quyết toán một lần, người thua không thể duyệt lại. Chạy cả `ACCEPTED` và `REJECTED`. Không gọi NCC.
4. `tests/smm-p36-unknown-review-race.test.mjs` (mới): 11 ca kiểm thử logic index, điều kiện staging, vị trí fault injection và tính đầy đủ của script. Đây chủ yếu là **logic/tĩnh**, chưa phải race MongoDB thật.
5. `package.json` và `.env.example`: lệnh `smm:smoke:review-race:staging` và hai cờ xác nhận mặc định `false`.

## Chạy kiểm thử giao dịch thực tế (CHỈ staging riêng)

Cần cài đầy đủ dependencies của dự án, MongoDB replica set staging có sẵn index, tài khoản QA có tiền giả đủ và **ba admin VNHOST khác nhau**. Lệnh giữ tài liệu lỗi/đơn QA phục vụ kiểm toán, không xóa tự động:

```bash
NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false \
SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging MONGODB_URI='mongodb://...' \
SMM_P36_RACE_ACK=STAGING_P36_RACE_WRITES_ARE_OK \
SMM_P36_SETTLEMENT_ROLLBACK_ACK=STAGING_P36_SETTLEMENT_ROLLBACK_IS_OK \
npm run smm:smoke:review-race:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID ADMIN_C_ID
```

**Không chạy lệnh trên dữ liệu production hoặc với URL database thật.** Nếu không có đủ fixture/unique index, dừng và ghi nhận là chưa kiểm chứng. Các ACK là công tắc cho script thử nghiệm, không phải credential.

## Kết quả trong môi trường mã nguồn hiện tại

| Phép kiểm | Kết quả |
|---|---|
| `npm run test:smm:offline` | **276/276 đạt** (11 ca P36 mới) |
| `npm run test:marketplace` | **175/175 đạt**, static smoke và parse-check đạt |
| `node scripts/marketplace-parse-check.cjs` | **1.134 file TS/TSX**, 0 lỗi cú pháp (không phải typecheck) |
| `tsc --noEmit ... src/lib/smm/unknown-review-index-fence.ts` | **Đạt** (module thuần) |
| `npm run typecheck` toàn nguồn | **Không đạt** do thiếu `node_modules` (`mongoose`, `@types/node`, Next.js...) |
| Chạy script P36 trên MongoDB staging | **Chưa chạy**; máy không có dependencies/staging |
| NCC sandbox / production checkout | **Không chạy / vẫn tắt** |

## Kết luận và bước còn lại

P36 tạo kịch bản kiểm chứng mạnh hơn và chặn một cấu hình database thiếu index trước khi quyết toán, nhưng **chưa chứng minh transaction/race trên MongoDB staging**. Cần chạy smoke trên môi trường đủ dependencies, kiểm tra báo cáo 2 trường hợp và build/typecheck toàn nguồn trước khi tiến tới nghiệm thu C05/C06.

**Trạng thái:** 29/29 chức năng có mã ở mức một phần; 0/29 nghiệm thu đầy đủ; còn 29/29 cần hoàn thiện hoặc nghiệm thu. Không sẵn sàng production.

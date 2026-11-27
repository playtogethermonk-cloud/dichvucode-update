# P40 – Kiểm chứng chuỗi biến động ví và biên bản MongoDB CI

**Nguồn kế thừa:** `VNHOST_V454_SMM_P39_VNHOST_BALANCE_LOG_AUDIT_LATEST_SAFE_SOURCE.zip` (2.198 file). Giữ nguyên các file không thuộc thay đổi P40.

## Phát hiện và sửa chữa

P39 đã kiểm tra từng dòng `LogBalance` (chủ ví, đơn, loại CAPTURE/REFUND, số tiền, phép cộng/trừ) và tổng biến động. Nhưng một dòng vẫn có thể bị ghi sai **cả** `moneyBefore` và `moneyAfter` một lượng bằng nhau, khiến từng dòng lẫn tổng đều hợp lệ trong khi không còn tạo thành lịch sử số dư liên tục. Đây là khoảng trống kiểm toán độc lập với số lượng unit test.

P40 thêm module thuần `src/lib/smm/ephemeral-ci-balance-trail.ts`:

- Mỗi `LogBalance` là một cạnh có hướng từ `moneyBefore` đến `moneyAfter`, mang `moneyChange`.
- Để tất cả các cạnh tạo thành **một chuỗi biến động khả thi** từ số dư khởi tạo tới số dư cuối, áp dụng điều kiện đường đi Euler: bậc vào/ra tại các số dư đầu/cuối, các bậc cân bằng tại số dư trung gian và tính liên thông yếu của toàn bộ cạnh.
- Không dựa trên thứ tự trả về của MongoDB hay `createdAt` (nhiều transaction có thể có timestamp trùng); điều kiện này chứng minh **tồn tại một chuỗi hợp lệ**, không chứng minh thứ tự thời gian thực tế.
- Từ chối dòng sai số nguyên an toàn, tiền âm, biến động 0, phép cộng sai, tổng tiền sai, chuỗi đứt đoạn, vòng biến động không liên thông và >1.500 dòng.
- Script CI P37/P38/P39 gọi kiểm toán P40 **sau** hai kiểm toán sổ SMM/`LogBalance` và **trước** khi thông báo PASS. Bổ sung phép thử âm chỉ thay đổi dữ liệu **trong RAM**, cố tình làm lệch `moneyBefore` và `moneyAfter` của một log, bắt buộc kiểm toán P40 phát hiện. Không sửa dữ liệu MongoDB.

## Bằng chứng CI để nghiệm thu sau này

Workflow `.github/workflows/smm-p37-ephemeral-replica-set.yml` được giữ nguyên tên file:

1. Chạy các smoke transaction MongoDB replica set riêng, có bảo vệ CI/local-only, kiểm tra sổ SMM P38, `LogBalance` P39 và chuỗi số dư P40.
2. Sau khi **mọi kiểm tra đã PASS**, ghi `smm-p40-mongo-ci-receipt.json` vào `RUNNER_TEMP` với quyền 0600, tạo mới (`wx`), gồm `commitSha`, `runId`, số đơn/bút toán/log, kiểm chứng âm, `supplierCallsMade: 0`, `productionValidated: false`; không chứa dữ liệu cá nhân hay secrets.
3. Tải biên bản lên Actions artifact 14 ngày (fail nếu thiếu biên bản). Chạy job **application-typecheck-build độc lập**, gồm `npm ci`, `npm run typecheck`, `npm run build` với checkout SMM tắt.
4. Hai job CI mới chỉ **được khai báo**, **chưa có log chạy thực tế**. Một file JSON in PASS trên máy không phải bằng chứng nghiệm thu; cần commit SHA, Actions run và log job.

## Kết quả đã thực thi trong môi trường này

| Kiểm tra | Kết quả |
|---|---|
| SMM offline | **324/324 đạt**, 15 ca P40 mới |
| Marketplace unit | **175/175 đạt** |
| Marketplace static smoke | Đạt |
| Quét cú pháp TS/TSX | **1.139 file, 0 lỗi parse** |
| TypeScript module thuần P40 | Đạt |
| YAML hai job Actions | Hợp lệ theo parser YAML |
| Typecheck toàn ứng dụng và Next.js build | **Chưa chạy thành công**, thiếu dependencies (`node_modules`) |
| MongoDB replica set / Docker / GitHub Actions | **Chưa chạy thực tế**, không có MongoDB/Docker ở đây |
| NCC sandbox thật | **Không gọi** |

## Cách kiểm chứng thực tế

- Trên GitHub Actions của repository chứa mã nguồn, chạy workflow `SMM P40 - isolated transaction and continuous VNHOST balance-history audit` (file `.github/workflows/smm-p37-ephemeral-replica-set.yml`).
- Xem hai job `synthetic-mongo-transactions` và `application-typecheck-build`, lưu URL run, commit SHA và artifact `smm-p40-ephemeral-mongo-receipt` khi job MongoDB PASS.
- Nếu một job thất bại, coi tính năng chưa nghiệm thu; không sửa tay receipt để đổi trạng thái. Kiểm thử NCC sandbox riêng khi có endpoint cho phép test và môi trường được cấu hình chính xác.

**Tiến độ 29 mục:** 29/29 đã có mã một phần; 0/29 nghiệm thu đầy đủ; 29/29 còn hoàn thiện/kiểm chứng. Production checkout và provider writes vẫn khóa.

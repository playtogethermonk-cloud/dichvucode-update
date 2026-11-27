# P37 – CI chạy kiểm thử giao dịch SMM trên MongoDB replica set riêng

**Nguồn kế thừa:** `VNHOST_V454_SMM_P36_REVIEW_RACE_ROLLBACK_LATEST_SAFE_SOURCE.zip` (2.172 file, được giữ nguyên ngoài phạm vi thay đổi).

## Vấn đề và thay đổi

Trước P37, các script P24/P26/P36 yêu cầu người vận hành tự dựng replica set, thêm user/admin có sẵn tiền và thêm NCC/dịch vụ QA, khiến kiểm thử giao dịch khó lặp lại và **chưa từng có kết quả chạy thực trong môi trường này**. P37 tạo tuyến CI có dữ liệu giả riêng thay vì tiếp tục chỉ thêm assertion đọc file:

- `src/lib/smm/ephemeral-ci-gate.ts`: quy tắc thuần chỉ chấp nhận đồng thời `CI=true`, `GITHUB_ACTIONS=true`, `NODE_ENV=development`, `SMM_MODE=mock`, `SMM_CHECKOUT_ENABLED=false`, các cờ tài chính/dispatch/review QA, ACK P37 và URI MongoDB **chính xác** tới `127.0.0.1:27017/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=true`; từ chối URI remote, user/pass, db khác hay tùy chọn kết nối lạ.
- `scripts/smm-p37-ephemeral-ci-integration.ts`: từ chối môi trường sai **trước khi mở kết nối**; tắt `autoCreate`/`autoIndex` mặc định trước khi kết nối, kiểm tra database trống và replica set `rs0`, tạo unique index thực tế **chỉ trong DB disposable**, user giả 1 khách + 3 admin, NCC/dịch vụ giả. Sau đó chạy các smoke P24 (accepted/partial/rejected/timeout), P26 (race+rollback), P36 (Admin B/C cạnh tranh và rollback). Mọi subprocess phải exit 0; kiểm tra tổng cuối không có đơn production, không có NCC request, không trùng businessKey và số tiền giữ khớp.
- `.github/workflows/smm-p37-ephemeral-replica-set.yml`: khi mở Pull Request liên quan SMM hoặc chạy thủ công, runner mới cài dependencies qua `npm ci`, dựng Docker MongoDB 7 `rs0` local, chạy test logic và smoke P37, xóa container **dù job thành công hay thất bại**. Không đọc secrets, không liên hệ NCC.
- `tests/smm-p37-ephemeral-ci.test.mjs`: 6 kiểm thử mới về gate, URI ngoài phạm vi, workflow, bootstrap trước I/O và bất biến kiểm toán cuối.
- `package.json`: thêm `npm run smm:ci:staging`.

## Kiểm thử thực hiện trong lượt P37 này

| Kiểm tra | Kết quả |
|---|---|
| `npm run test:smm:offline` | **282/282 đạt**, trong đó P37 mới 6/6 |
| `node --test tests/marketplace-*.test.mjs` | **175/175 đạt** |
| `node scripts/marketplace-static-smoke.cjs` | Đạt |
| `node scripts/marketplace-parse-check.cjs` | **1.136 TS/TSX, 0 lỗi parse** (không phải typecheck) |
| `tsc --noEmit ... src/lib/smm/ephemeral-ci-gate.ts` | Đạt |
| Phân tích cú pháp YAML | Hợp lệ |
| `npm ci`, `typecheck`, `build` toàn dự án | **Chưa xác nhận tại máy hiện tại** (không có dependencies) |
| Workflow MongoDB 7 trên GitHub Actions | **Chưa chạy**; chỉ đã chuẩn bị mã và cấu hình |
| NCC sandbox/production | **Không chạy**, vẫn khóa |

## Cách thực thi và tiêu chuẩn nghiệm thu

Khi đưa P37 vào repository GitHub, dùng **Actions → SMM P37 - isolated replica-set transaction smoke → Run workflow**, hoặc tạo Pull Request thay đổi SMM để workflow tự chạy. Kiểm tra log `P37 outcome: PASS` / JSON kết thúc, số lần gọi NCC bằng 0, kết quả P24/P26/P36 và kết quả `npm ci`. Job phải thành công trên máy runner mới có thể ghi **"MongoDB replica-set integration smoke đạt"**.

Điều kiện để nghiệm thu chức năng **C05/C06** còn bao gồm: chạy các trường hợp với NCC sandbox thật (một nhà cung cấp thử nghiệm), đối chiếu ví VNHOST staging có dữ liệu tương thích, typecheck/build toàn dự án, xét duyệt bảo mật và kiểm tra hồi quy đầy đủ. P37 **không bật checkout, không mở lệnh `add/cancel/refill` thật và không chứng minh production an toàn**.

**Số đếm:** 29 có mã một phần; 0 nghiệm thu 100%; 29 còn cần hoàn thiện/nghiệm thu.

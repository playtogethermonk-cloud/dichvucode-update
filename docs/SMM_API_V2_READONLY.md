# SMMv2 API chỉ đọc (C09, cập nhật P42)

**Trạng thái:** Mã nguồn đang được triển khai, **chưa** kiểm thử HTTP/MongoDB end-to-end, chưa tương thích đầy đủ SMMv2 và chưa bật giao dịch mua/hủy/refill. Tài liệu này đối chiếu trực tiếp với `src/app/api/v2/route.ts`, `src/lib/smm/api-contract.ts`, `src/services/smm/api-key.service.ts` và các model trong P42; thay thế thông tin cũ ở tài liệu Phase 4/7.

## Giao thức và dữ liệu trả về

- Chỉ nhận `POST /api/v2`, `Content-Type: application/x-www-form-urlencoded` (có thể thêm `charset=UTF-8`), body tối đa **8 KiB**, UTF-8 hợp lệ. GET trả HTTP **405**.
- Bắt buộc đúng một `key` dạng `smm_` + **64 ký tự hex thường**, một `action`. Chỉ có `services`, `balance`, `status` được phép. Khóa riêng này không phải khóa API Agency/VNHOST cũ.
- `action=services`: tra danh mục qua `listSmmCatalog` của người dùng khóa, trả `service` (ID nội bộ MongoDB), tên, loại, giá VND/1000, min/max và khả năng hậu mãi. Chưa dùng numeric service aliases kiểu SMMv2 thông dụng.
- `action=balance`: trả số dư khả dụng VND (`money - reservedMoney`, không âm). Không tự tạo bút toán.
- `action=status&order=<24hex>`: chỉ một ID đơn nội bộ, trả trạng thái và tiền đã tính (`charge`) bằng VND. Không có dữ liệu chính xác `start_count`/`remains` nên trả `null`.
- `action=status&orders=<24hex>,<24hex>`: 1–50 ID không trùng (không phân biệt hoa/thường), kết quả là map theo ID yêu cầu. Truy vấn `SmmOrder` luôn có **userId chủ khóa**, đơn thiếu/khác chủ đều trả `{error: "Mã đơn không tồn tại"}` như nhau, không tiết lộ chủ đơn.
- Từ P42: trước khi tra API key và ghi lượt giới hạn, từ chối **mọi** tham số lạ, trùng tên hay không thuộc action; `services`/`balance` chỉ được có `key`, `action`; `status` phải có đúng một trong `order` hay `orders`; `order` không nhận nhiều mã phân tách dấu phẩy.
- HTTP lỗi: **400** form/ID sai, **401** khóa/IP/tài khoản không hợp lệ, **403** API chưa bật hoặc action ghi/chưa hỗ trợ, **429** hết số lượt trong cửa sổ, **503** lỗi máy chủ/DB. Tránh in chi tiết lỗi kỹ thuật hay secrets. Mỗi phản hồi có `Cache-Control: no-store` và `X-Content-Type-Options: nosniff`.
- **Thay đổi hành vi P42:** trước đây nhánh catch trả HTTP 200 cho nhiều lỗi; khách đại lý phải cập nhật logic kiểm tra HTTP status. Không có `add`, `cancel`, `refill`, `refill_status` trong giao thức đang mở.

## Khóa và giới hạn hiện tại trong mã

- `rotateSmmApiKey()` tạo khóa `smm_` + 64 hex ngẫu nhiên từ `randomBytes(32)`; database `smm_api_keys` chỉ lưu SHA-256, `prefix` **16 ký tự**, cùng metadata. Khóa rõ chỉ trả một lần tại thời điểm xoay, không đưa vào nhật ký.
- Unique index trên `userId` cho phép **một bản ghi khóa / người dùng**; xoay khóa dùng `findOneAndUpdate(..., {upsert: true})` thay thế khóa trên bản ghi đó, thu hồi đổi `status=revoked`. Không có trường `scope` độc lập trong model; quyền đọc bị giới hạn bằng action whitelist của route, **không** kế thừa scope `*` của Agency.
- Chỉ bật API khi `SMM_MODE=mock` hoặc `live` **và** `SMM_READONLY_API_ENABLED=true`. Không có cờ bật giao dịch NCC.
- Model `smm_api_rate_windows` giữ bộ đếm theo `keyId + windowStart` với unique index; mức mặc định **60 request/phút** cho khóa, tối đa 600 theo schema. Xung đột unique khi vượt hạn mức cho HTTP 429; từ P42 lỗi MongoDB khác trả 503, không giả là vượt hạn mức.
- `ipWhitelist` hiện đối chiếu **đúng chuỗi địa chỉ IP**, chưa hỗ trợ matching CIDR. `SMM_TRUSTED_CLIENT_IP_HEADER` chỉ chấp nhận `cf-connecting-ip` hoặc `x-real-ip`; chỉ cấu hình sau khi reverse proxy **ghi đè/loại bỏ** header do client gửi. Cấu hình sai proxy có thể khiến whitelist IP không an toàn.
- API key phải được gửi trong POST body qua HTTPS; không đưa vào URL, logs hay client analytics.

## Cần nghiệm thu trước khi mở rộng

1. Cài dependencies và chạy toàn app `npm run typecheck`/`npm run build`; chạy thử HTTP và MongoDB staging với khóa thật được tạo trong môi trường thử nghiệm.
2. Thử race xoay/thu hồi khóa, giới hạn đồng thời và unique index thực, IP whitelist/proxy, 50 đơn của cùng hoặc khác user, trạng thái MongoDB/HTTP khi DB lỗi. P42 hiện có kiểm thử unit thuần và kiểm tra tĩnh, **chưa** nghiệm thu end-to-end.
3. Thiết kế numeric aliases và API ghi **chỉ sau** đối soát ví VNHOST, idempotency NCC, xử lý `UNKNOWN_UPSTREAM` và QA staging/NCC sandbox đạt.

**Production:** checkout và lệnh ghi NCC vẫn khóa. API SMMv2 hiện tại không phải cam kết tương thích hoàn toàn với các reseller bên ngoài.

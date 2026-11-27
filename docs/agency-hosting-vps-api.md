# VNHost Agency API — Hosting & Cloud VPS

Phiên bản triển khai: 2.0 (14/11/2026)

## Xác thực

Developer API sử dụng bộ credential riêng cho từng ứng dụng:

- `api-username`
- `api-app`
- `api-secret`

Secret chỉ hiển thị một lần khi tạo hoặc rotate và chỉ được lưu dưới dạng hash. Mỗi ứng dụng có thể có scope, IP whitelist và rate limit riêng.

### Lấy token

```http
POST /api/agency/get-token
api-username: YOUR_USERNAME
api-app: YOUR_APP
api-secret: YOUR_SECRET
```

Response trả `auth-token` có hiệu lực 8 giờ.

### Gọi API nghiệp vụ

```http
api-username: YOUR_USERNAME
api-app: YOUR_APP
api-secret: YOUR_SECRET
auth-token: YOUR_JWT
Content-Type: application/json
```

API Key cũ không còn được REST gateway chấp nhận. Credential cũ có thể được migrate sang identity mới trong Profile; secret cũ chỉ tiếp tục hoạt động nếu chủ sở hữu vẫn biết plaintext API Key trước đó.

## Scope

| Scope | Quyền |
|---|---|
| `hosting:read` | Đọc catalog và đơn Hosting của chính tài khoản |
| `hosting:write` | Tạo đơn Hosting |
| `vps:read` | Đọc catalog, OS và đơn VPS của chính tài khoản |
| `vps:write` | Tạo đơn VPS |

Có thể dùng `*` để cấp toàn quyền. Hãy chỉ cấp scope tối thiểu cần thiết.

## Rate limit hiện hành

- Lấy token: 10 request/phút/IP; khi vượt giới hạn trả `429` và `Retry-After`.
- API nghiệp vụ: theo `rateLimitPerMin` của từng API credential; giá trị mặc định hiện tại là 60 request/phút/credential (có thể cấu hình tối đa 1000).
- Đây không phải mức 600 request/phút của tài liệu tham khảo CloudNest.

## Response envelope và HTTP status

Thành công:

```json
{
  "error": 0,
  "data": {},
  "message": "...",
  "meta": { "requestId": "req_...", "timestamp": "2026-11-13T...Z" }
}
```

Lỗi dùng `{ "error": <HTTP code>, "message": "...", "meta": ... }`.

| HTTP | Ý nghĩa |
|---|---|
| 200 | Đọc thành công hoặc replay request idempotent |
| 201 | Tạo đơn mới thành công |
| 400 | Body/query không hợp lệ hoặc số dư không đủ |
| 401 | Thiếu/sai API Username/App/Secret hoặc JWT |
| 403 | Thiếu scope, IP không nằm trong whitelist hoặc quyền bị chặn |
| 404 | Không tìm thấy gói/đơn |
| 409 | Idempotency key trùng với payload khác hoặc xung đột dữ liệu |
| 422 | Điều kiện nghiệp vụ không đáp ứng |
| 429 | Vượt rate limit |
| 502 | Provider/upstream lỗi; kết quả cấp phát có thể chưa xác định |
| 503 | Tính năng commerce/provisioning đang tắt |

## Số dư khả dụng và khoản đang giữ

Các endpoint `GET /api/agency/account/balance` và `GET /api/agency/account/me` trả các trường:

- `balance` / `availableBalance`: số dư có thể sử dụng = `totalBalance - reservedBalance`.
- `totalBalance`: số dư sổ cái hiện tại (`money` trong ví).
- `reservedBalance`: phần tạm giữ cho yêu cầu VPS đang chờ kết quả từ nhà cung cấp.

Với yêu cầu mua VPS, VNHost kiểm tra số dư khả dụng và tạo khoản giữ nguyên tử trước khi gọi provider. Khoản giữ không ghi giảm `totalBalance` và chưa tạo giao dịch trừ tiền. Khi provider xác nhận tạo VPS thành công, khoản giữ được chuyển thành giao dịch ghi nợ. Khi provider từ chối rõ ràng, VNHost giải phóng khoản giữ, đánh dấu đơn `failed`/`not_charged` và không tạo giao dịch hoàn tiền. Nếu timeout, lỗi kết nối hoặc HTTP 5xx làm kết quả chưa xác định, khoản giữ được duy trì để đối soát và VNHost không tự gửi lại lệnh tạo VPS.

`balance` trong response tạo đơn là số dư khả dụng sau khi giữ tiền (ở chế độ queue) hoặc sau khi ghi nợ (khi cấp phát trực tiếp thành công). Giao diện tài khoản cũng hiển thị số dư khả dụng, không hiển thị phần đang giữ như tiền có thể chi tiêu. Ledger khoản giữ nằm trong hồ sơ ví, chỉ giữ các khoản đang hoạt động và tối đa 100 bản ghi đã kết thúc gần nhất để giới hạn kích thước document.

## Hosting endpoints

### `GET /api/agency/hosting/products`

Query: `page` (mặc định 1), `limit` (1–100, mặc định 50), `search`.

Trả các gói Hosting active và các chu kỳ đang được cấu hình trong VNHost. Giá luôn được tính lại phía server khi đặt mua.

### `POST /api/agency/hosting/orders`

Bắt buộc header `Idempotency-Key` có độ dài 8–128 ký tự ASCII thuộc nhóm chữ, số, `.`, `_`, `:`, `-`.

```http
POST /api/agency/hosting/orders
api-username: YOUR_USERNAME
api-app: YOUR_APP
api-secret: YOUR_SECRET
auth-token: YOUR_JWT
Idempotency-Key: 0d9141c2-6b1d-4f06-9136-724c8a8db0d7
Content-Type: application/json
```

```json
{
  "packageId": "hosting-basic",
  "domain": "example.com",
  "months": 12,
  "coupon": "WELCOME10"
}
```

Các field: `packageId` (bắt buộc), `domain` (bắt buộc), `months` (bắt buộc, 1–120; chu kỳ phải có cấu hình), `coupon` (tùy chọn), `username` (tùy chọn, 3–16 ký tự chữ thường/số), `password` (tùy chọn, 8–128 ký tự). Nếu username không được cung cấp, service provisioning hiện có tự sinh theo domain. Email contact lấy từ hồ sơ tài khoản VNHost và phải hợp lệ.

Cùng key và cùng payload ý định mua trả lại đơn đã tạo (`200`, `idempotent: true`). Cùng key nhưng payload khác trả `409`. Key mới sẽ tạo ý định giao dịch mới.

### `GET /api/agency/hosting/orders`

Query: `page`, `limit`, `status`. Chỉ trả đơn của tài khoản sở hữu API credential hiện tại.

### `GET /api/agency/hosting/orders/{id}`

`id` là Mongo ObjectId. Chỉ chủ sở hữu đơn có thể đọc.

## VPS endpoints

### `GET /api/agency/vps/products`

Query: `page`, `limit`, `site` (`VNCLOUD`, `CLOUDNEST`, `H2CLOUD`), `search`.

### `GET /api/agency/vps/products/{id}`

`id` có thể là Mongo ObjectId, legacy ID, slug hoặc provider product ID.

### `GET /api/agency/vps/os`

Trả danh sách OS được công bố trong catalogue VNHost.

### `POST /api/agency/vps/orders`

Bắt buộc `Idempotency-Key` như API Hosting.

```http
POST /api/agency/vps/orders
api-username: YOUR_USERNAME
api-app: YOUR_APP
api-secret: YOUR_SECRET
auth-token: YOUR_JWT
Idempotency-Key: 32c0d23e-3e63-4d56-9d1c-6e62a1e14b2c
Content-Type: application/json
```

```json
{
  "packageId": "cloudnest-494",
  "billingCycle": "monthly",
  "os": "7",
  "cpu": 1,
  "ram": 2,
  "disk": 30,
  "quantity": 1
}
```

`site` có thể truyền như một field tùy chọn để kiểm tra chéo; server luôn lấy site chuẩn từ cấu hình sản phẩm và từ chối nếu không khớp. `cpu`, `ram`, `disk` là cấu hình tổng mong muốn, không phải lượng addon.

Nếu lỗi truyền tải hoặc HTTP 5xx làm kết quả provider không xác định, VNHost giữ đơn ở `reconciliation_required` và không tự hoàn tiền/không gọi provider lần hai. Dùng lại đúng `Idempotency-Key` để truy vấn lại trạng thái ban đầu; không tạo key mới cho cùng một yêu cầu đang đối soát. Đơn cần được admin kiểm tra với nhà cung cấp.

### `GET /api/agency/vps/orders`

Query: `page`, `limit`, `status`, `site`. Chỉ trả đơn của tài khoản hiện tại.

### `GET /api/agency/vps/orders/{id}`

`id` là Mongo ObjectId. Thông tin trả về không bao gồm mật khẩu root.

## Gia hạn và hủy dịch vụ

Các endpoint sau yêu cầu `Idempotency-Key`:

- `POST /api/agency/hosting/orders/{id}/renew`
- `POST /api/agency/hosting/orders/{id}/cancel`
- `POST /api/agency/vps/orders/{id}/renew`
- `POST /api/agency/vps/orders/{id}/cancel`

Thao tác được ghi vào operation ledger theo credential + resource + action + idempotency key. Replay cùng payload trả kết quả đã ghi; cùng key nhưng payload khác trả `409`. Khi thao tác cần xử lý bất đồng bộ, API có thể trả `202` cùng trạng thái operation.

## Webhooks

Subscription CRUD:

- `GET /api/agency/webhooks`
- `POST /api/agency/webhooks`
- `PATCH /api/agency/webhooks/{id}`
- `DELETE /api/agency/webhooks/{id}`
- `POST /api/agency/webhooks/{id}/test`
- `GET /api/agency/webhooks/{id}/deliveries`
- `POST /api/agency/webhooks/{id}/deliveries/{deliveryId}/retry`

Webhook hỗ trợ các sự kiện Hosting/VPS được phát từ luồng đặt đơn, thao tác dịch vụ và provisioning. Mỗi payload có event ID ổn định để consumer khử trùng. Delivery gửi chữ ký HMAC-SHA256, retry tối đa 8 lần với backoff và tôn trọng `Retry-After`. URL đích được kiểm tra để từ chối địa chỉ nội bộ/private và giảm rủi ro SSRF/DNS rebinding. Secret webhook chỉ hiển thị một lần.

## Giới hạn phạm vi hiện tại

- Renew/cancel và webhook subscription/delivery đã được bổ sung.
- Không có endpoint `/api/v1/...` mới; các API duy trì namespace tương thích hiện hành `/api/agency/...`.
- Checkout vẫn chịu các cờ an toàn môi trường hiện có: `SERVICE_HOSTING_COMMERCE_ENABLED`, `SERVICE_VPS_COMMERCE_ENABLED`, `SERVICE_PROVISION_MODE`, `ALLOW_PRODUCTION_SERVICE_PROVISIONING`.

## Gợi ý kiểm thử sandbox

1. Tạo API credential chỉ có `hosting:read`/`vps:read` và xác minh POST bị `403`.
2. Gọi danh mục, tạo đơn với một key, sau đó gửi lại cùng key/payload và kiểm tra chỉ có một đơn.
3. Gửi lại cùng key nhưng thay domain hoặc thông số VPS và kiểm tra `409`.
4. Dùng key thiếu `Idempotency-Key`, domain sai, package không tồn tại và số dư không đủ để xác minh lỗi.
5. Kiểm tra `GET /orders` và `GET /orders/{id}` không thể đọc đơn thuộc tài khoản khác.
6. Dùng môi trường staging để thử provider timeout/5xx và xác minh đơn chuyển `reconciliation_required`, không bị hoàn tiền tự động.

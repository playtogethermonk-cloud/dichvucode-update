# PATCH NOTES — CloudNest VPS Start / Unexpected HTML JSON Error

Ngày: 15/11/2026
Source nền: `vnhost_vps_renewal_only_reserved_balance_2026-11-15.zip`
Đối chiếu hợp đồng: `cloudnest.md`, mục VI.2 — Hành động với VPS VN.

## 1. Hợp đồng CloudNest được xác minh trong cloudnest.md

Tài liệu ghi rõ thao tác bật VPS:

- Endpoint: `https://client.cloudnest.vn/api/agency/vps/action-vps`
- Method: `POST`
- Header bắt buộc: `content-Type: application/json`, `api-username`, `api-app`, `api-secret`, `auth-token`
- Body: `action` là chuỗi; giá trị `on` dùng để bật VPS; `vps-id` có kiểu `long`.

## 2. Các lỗi/rủi ro phát hiện ở source

1. Client gửi `vps-id` từ `remoteId` dưới dạng chuỗi, trong khi tài liệu quy định kiểu `long`.
2. `authRejected()` trước đây coi bất kỳ `error: 1` nào cũng là token/auth failure. Tài liệu CloudNest dùng `error: 1` cho lỗi nghiệp vụ nói chung; vì vậy thao tác Start có thể bị gửi lại lần thứ hai không cần thiết.
3. `rawRequest()` parse body JSON an toàn nhưng trường hợp provider trả HTML có thể đưa phần HTML vào message lỗi và làm khó chẩn đoán endpoint/redirect/WAF.
4. Token được cache vô thời hạn trong process, trong khi `cloudnest.md` ghi mã kết nối có thay đổi theo lịch trong ngày.
5. Nếu chính route tRPC bị reverse proxy/Next trả HTML, client tRPC có thể hiện `Unexpected token '<'` thay vì lỗi API có thể hiểu được.

## 3. Thay đổi đã thực hiện

### `src/services/providers/vps-agency.client.ts`

- Serialize `vps-id` thành JSON number khi ID là số nguyên an toàn, tương thích kiểu `long` trong tài liệu; ID chuỗi không phải số được giữ nguyên để không phá provider khác.
- Chỉ refresh token khi HTTP trả 401/419 hoặc payload lỗi có thông điệp thực sự liên quan đến token/auth/credentials.
- Không retry action chỉ vì `error: 1`, tránh gửi lệnh bật/tắt/restart trùng khi provider đã xử lý nhưng trả lỗi nghiệp vụ.
- Cache auth-token với TTL 45 phút để chủ động làm mới trước chu kỳ thay đổi token được nêu trong tài liệu.
- Không tự động follow redirect của API endpoint.
- Phát hiện HTML, redirect và payload không phải JSON; trả lỗi có HTTP status/content type/đường dẫn, không chuyển nguyên trang HTML thành message cho khách.
- Log cảnh báo chỉ gồm site, path, status, content type và redirect flag; không log username/secret/token hoặc raw HTML.

### `src/trpc/client.tsx`

- Chuẩn hóa phản hồi HTML từ route tRPC/reverse proxy thành lỗi JSON tRPC có message rõ ràng.
- Giải quyết trường hợp route nội bộ trả trang HTML thay vì JSON, tránh hiện `Unexpected token '<'`.
- Không thay đổi payload khi response là JSON bình thường.

### `src/app/customer/history/vps/dashboard/[id]/VpsDetailClient.tsx`

- Nếu parser vẫn nhận lỗi HTML ngoài dự kiến, hiển thị thông báo hướng dẫn phù hợp thay vì lỗi JavaScript khó hiểu.

## 4. Request Start sau khi vá

```http
POST https://client.cloudnest.vn/api/agency/vps/action-vps
Content-Type: application/json
api-username: <configured username>
api-app: <configured app>
api-secret: <configured secret>
auth-token: <token from /get-token>

{
  "action": "on",
  "vps-id": 123456
}
```

`vps-id` ở trên được gửi dưới dạng JSON number nếu là numeric string hợp lệ.

## 5. Kết quả kiểm tra

- TypeScript/TSX transpile syntax: 3/3 file pass.
- Static contract assertions: endpoint/action/header/body mapping đối chiếu `cloudnest.md`.
- Full `typecheck`, lint, build: chưa xác nhận trong môi trường này vì ZIP không bao gồm `node_modules`.
- Live CloudNest request: chưa chạy vì cấu hình credentials được lưu trong database của production và không có DB/provider secret trong source ZIP.

## 6. Triển khai và xác minh production

Sau khi deploy, kiểm tra log `vps-agency` cho event `VPS provider returned HTML instead of JSON`. Nếu provider vẫn trả HTML, log mới sẽ cho thấy status/content type/path để phân biệt auth, endpoint, reverse proxy hoặc WAF. Không retry Start tự động khi response HTML/không rõ kết quả.

# P45.6 — API đại lý SMMv2 có quyền đặt đơn thật, có giới hạn (C09)

**Mã nguồn đã triển khai; chưa nghiệm thu giao dịch production.** Đây là phần mở rộng của tài liệu P42 `SMM_API_V2_READONLY.md` (tài liệu P42 còn đúng cho các action đọc). Không tuyên bố tương thích SMMv2 đầy đủ: `service` và `order` dùng MongoDB ObjectId (24 hex), tiền VND, `add` bất đồng bộ. Không tự động `cancel/refill` qua API reseller.

## Cấu hình và quản lý quyền

- API đọc: `SMM_MODE=live`, `SMM_READONLY_API_ENABLED=true` (đồng thời các action đọc vẫn được phép trong chế độ mock khi bật flag đọc).
- API đặt đơn: **thêm** `SMM_V2_WRITE_API_ENABLED=true`, `NODE_ENV=production`, `SMM_MODE=live`, `SMM_CHECKOUT_ENABLED=true`, `SMM_LIVE_SEND_ENABLED=true`, secret worker dài và hostname NCC allowlist hợp lệ. API tự gọi `reserveLiveSmmOrder()` — nơi đòi hỏi **MongoDB replica set, indexes, khoản giữ tiền nguyên tử, ledger và send-intent duy nhất**.
- `SMM_V2_MAX_ORDER_VND=1000000` là hạn mức **một đơn**, mặc định 1.000.000 VND nếu không đặt. Nếu đặt sai định dạng, API từ chối chứ không bỏ qua hạn mức. Hạn mức này không phải hạn mức ngày/tháng; cần bổ sung hạn mức ngân sách trước khi cho reseller quy mô lớn.
- Khóa cũ và khóa tạo ở chế độ `read` **không bao giờ** tự có quyền chi tiền. Chủ tài khoản phải chủ động chọn `orders.write` trên `/smm/api` để **đổi khóa** (khóa cũ lập tức mất hiệu lực). Key được hash SHA-256, bản rõ chỉ trả một lần, hết hạn 90 ngày.
- Khóa `orders.write` yêu cầu 1–10 IP hợp lệ (không trùng), và `SMM_TRUSTED_CLIENT_IP_HEADER=cf-connecting-ip` hoặc `x-real-ip`. Proxy phải **ghi đè** header và từ chối header do client tự đưa vào; nếu chưa bảo đảm được việc này, không cấp khóa ghi. Mỗi khóa ghi mặc định 20 request/phút, chia sẻ mọi action. Token/IP không truyền trong URL.
- `SMM_V2_WRITE_API_ENABLED=true` chỉ **cho phép cấp/kiểm tra quyền**; không tự biến các khóa read-only thành khóa mua hàng và không thay thế các điều kiện database/NCC.

## Giao thức HTTP

Tất cả request: `POST /api/v2`, `Content-Type: application/x-www-form-urlencoded`, UTF-8, tối đa 8 KiB. Tất cả action bắt buộc chính xác một `key` + `action`; không có key hoặc tham số lạ/trùng đều bị từ chối trước khi chạm MongoDB.

1. `action=services`, `balance`: giữ nguyên API P42.
2. `action=status&order=<24hex>` hoặc `orders=<24hex>,...`: tối đa 50 mã đơn. Chỉ thấy đơn **không phải QA** thuộc chính chủ khóa. `start_count`/`remains` `null` nếu chưa có dữ liệu xác nhận từ NCC.
3. `action=quote&service=<24hex>&quantity=<integer>`: lấy `expected_total_vnd` theo hạng khách tại thời điểm trả lời, `currency=VND`, `indicative=true`. Giá có thể thay đổi đến khi transaction giữ tiền.
4. `action=add&service=<24hex>&link=<https-url>&quantity=<integer>&expected_total_vnd=<vnd-integer>&request_id=<unique-id>`: chỉ chấp nhận khóa `orders.write`, số tiền nguyên từ 1 đến tối đa cấu hình, số lượng 1–1.000.000.000 trong min/max dịch vụ. Link HTTPS công khai, không có user/password, IP đích hoặc fragment tùy tiện. `request_id` gồm chữ/số/gạch nối/gạch dưới, dài 10–100, duy nhất theo user.

Ví dụ tuần tự (chỉ minh họa trường, **không phải lệnh gọi NCC trực tiếp**):

```text
key=smm_<64-hex>&action=quote&service=<24hex>&quantity=1000
key=smm_<64-hex>&action=add&service=<24hex>&link=https%3A%2F%2Fexample.com%2Fpost&quantity=1000&expected_total_vnd=750&request_id=reseller_20261124_0001
key=smm_<64-hex>&action=status&order=<24hex-from-add>
```

Phản hồi `add` HTTP **202**:

```json
{
  "order": "<internal-24hex>",
  "status": "Pending",
  "reserved_vnd": 750,
  "charged_vnd": 0,
  "currency": "VND",
  "queued": true,
  "idempotent": false
}
```

HTTP 202 **không có nghĩa NCC đã nhận đơn**. API chỉ giữ tiền + tạo outbox trong MongoDB; worker riêng sẽ gửi một lần và quyết toán sau khi NCC xác nhận. Nếu khách gọi lại với cùng `request_id` + cùng service/link/quantity thì trả đúng đơn cũ, không giữ thêm tiền. Đổi payload với cùng request ID trả 409; tạo request ID mới có thể tạo đơn mới thật.

HTTP lỗi: 400 form/số lượng/link không hợp lệ, 401 key/IP không hợp lệ, 403 chưa mở API hoặc scope chưa được cấp, 409 giá thay đổi/hạn mức/ví thiếu/khóa đặt đơn xung đột, 429 quá giới hạn, 503 lỗi DB hoặc thiếu cấu hình production. Không lộ dữ liệu NCC/DB trong lỗi công khai.

## Không thuộc phạm vi đã nghiệm thu

- Không có numeric service aliases theo giao thức SMMv2 thông dụng; chưa có endpoint `cancel`, `refill`, `refill_status` cho reseller. Hậu mãi thực đi qua `requestAftercare` + admin phê duyệt + outbox riêng ở P45.5.
- Cần test HTTP end-to-end, MongoDB replica set thật, race giữa API và tRPC, rollback/lỗi khóa, IP proxy thực tế, NCC thực và kế toán VNHOST; CI TypeScript/Next production build trên mã P45.6 chưa chạy tại thời điểm lập tài liệu.
- Cần kiểm toán hạn mức giao dịch ngày, việc lộ/thu hồi khóa, tất cả đường ghi ví độc lập và nhật ký tài chính trước khi nhận khách thật.

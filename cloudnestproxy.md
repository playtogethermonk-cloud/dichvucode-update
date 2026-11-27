Mua & quản lý proxy
Proxy IPv4 tĩnh, bán theo ngày. Đọc ba điều dưới đây trước khi viết dòng mã đầu tiên.

Ba điểm khác hẳn phần VPS

1.
Tiền chỉ lấy từ số dư ví. Mua và gia hạn proxy đều cần số dư thật; không đủ thì trả 402 với available là số dư ví.
2.
Có trạng thái thứ ba: pending. Mã 202 nghĩa là tiền đã bị trừ nhưng việc giao / gia hạn chưa xác nhận xong (hiếm). Không phải lỗi, và không được gọi lại — đọc lại bằng GET hoặc chờ webhook, làm theo message nếu có. Gọi lại là mua/gia hạn thêm một lần nữa.
3.
Idempotency-Key gần như bắt buộc. Mua, gia hạn và đổi giao thức đều trừ tiền; gọi lại cùng khoá trả đúng kết quả lần đầu, nên header này là thứ chặn một lần retry tự động biến thành lần trừ tiền thứ hai. Xem cách dùng.
GET
/api/v1/proxy/products
mới
Chép
Danh mục proxy bán được, kèm bảng giá theo ngày ÁP DỤNG CHO TÀI KHOẢN CỦA KEY. Lọc theo danh mục: ?category=<slug>

Response
Chép
{
  "enabled": true,
  "products": [
    {
      "id": "6b2f…",
      "code": "proxy-dc-shared",
      "name": "Proxy Shared",
      "category": "dc-vn-shared",
      "dedicated": false,
      "min_days": 1,
      "max_days": 365,
      "max_quantity": 150,
      "type_change_fee_vnd": 1000,
      "tiers": [
        { "min_days": 1,  "max_days": 6,   "price_per_day_vnd": 900 },
        { "min_days": 7,  "max_days": 29,  "price_per_day_vnd": 800 },
        { "min_days": 30, "max_days": 365, "price_per_day_vnd": 720 }
      ]
    }
  ]
}
Lưu `code` hoặc `id`, ĐỪNG lưu `name` — tên hiển thị có thể đổi bất cứ lúc nào. Trường `product` ở các endpoint bên dưới nhận cả ba: code, id, hoặc slug `category`.
Tổng tiền = price_per_day_vnd × số ngày × số lượng. Bậc giá chọn theo SỐ NGÀY bạn thuê: thuê 30 ngày thì áp bậc 30-365, không phải cộng dồn từng bậc.
enabled = false nghĩa là đang ngừng BÁN MỚI. Đây là trạng thái bình thường, không phải lỗi — khi đó danh sách rỗng và các lệnh mua trả 503 proxy_unavailable. Proxy bạn đang có vẫn gia hạn và đổi giao thức được, theo bảng giá của tài khoản.
Sản phẩm chưa có bảng giá sẽ không xuất hiện ở đây, vì không thể mua được.
Giá này — cả bảng giá lẫn type_change_fee_vnd — là giá RIÊNG của tài khoản key (nhóm khách hàng của bạn), không phải giá niêm yết chung. Áp dụng cùng quy tắc cache như /plans: cache riêng theo key và thời hạn ngắn.
POST
/api/v1/proxy/quote
mới
Chép
Báo giá TRƯỚC khi mua. Không trừ tiền, không tạo gì.

Request body
Chép
{ "product": "proxy-dc-shared", "days": 30, "quantity": 10, "type": "http" }
Response
Chép
{
  "product_id": "6b2f…",
  "product": "proxy-dc-shared",
  "name": "Proxy VN dùng chung",
  "days": 30, "quantity": 10, "type": "http",
  "price_per_day_vnd": 720,
  "total_vnd": 216000,
  "balance_vnd": 500000,
  "affordable": true
}
Đi qua đúng bộ định giá mà lệnh mua dùng, nên total_vnd chính là số tiền sẽ bị trừ.
Đồng thời là chỗ kiểm tra hợp lệ rẻ nhất: sai số ngày, quá số lượng tối đa, hay sản phẩm ngừng bán đều lộ ra ở đây trước khi bạn động tới tiền.
Với key sandbox, balance_vnd là ví sandbox — nên affordable luôn đúng với ví mà lệnh mua thật sự trừ.
POST
/api/v1/proxy
mới
Chép
Mua proxy. Trừ SỐ DƯ VÍ. Trả 201 khi đã giao, 202 khi đã nhận đơn mà việc giao chưa xác nhận xong.

Request body
Chép
{ "product": "proxy-dc-shared", "days": 30, "quantity": 2, "type": "http",
  "username": "khach01", "password": "MatKhau123" }
Response
Chép
{
  "order_no": "DH2609200001",
  "charged_vnd": 43200,
  "refunded_vnd": 0,             // > 0 khi giao THIẾU vì máy chủ hết chỗ (partial = true)
  "state": "delivered",          // hoặc "pending" (HTTP 202)
  "requested": 2, "fulfilled": 2, "partial": false,
  "proxies": [
    {
      "id": "a91c…",
      "ip": "103.166.20.14", "port": 30012, "type": "http",
      "username": "u82013", "password": "s3cr3t",
      "connection": "103.166.20.14:30012:u82013:s3cr3t",
      "status": "active", "expires_at": "2026-10-20 09:15", "days_left": 30,
      "auto_renew": false, "price_per_day_vnd": 720, "dedicated": true
    }
  ]
}
🚨 202 state=pending nghĩa là TIỀN ĐÃ BỊ TRỪ nhưng việc giao chưa xác nhận xong (hiếm: lượt xử lý dừng giữa chừng, hoặc chưa đọc lại được danh sách). TUYỆT ĐỐI KHÔNG gọi lại endpoint này — gọi lại là mua thêm một đơn nữa. Hãy đọc GET /api/v1/proxy hoặc chờ webhook proxy.created (mỗi proxy một sự kiện, kèm order_no của đơn), và làm theo message nếu có (vd liên hệ hỗ trợ kèm order_no).
🚨 Hiếm (sự cố hệ thống lúc trừ ví): 202 state=pending KHÔNG có charged_vnd, kèm message = CHƯA RÕ đã trừ tiền chưa — chưa giao gì, không có webhook tự tới. Vẫn KHÔNG gọi lại; liên hệ hỗ trợ kèm order_no để được đối chiếu sổ ví rồi giao hàng hoặc hoàn tiền.
Luôn gửi header Idempotency-Key. Một lần retry của thư viện HTTP (hoặc một cú 524 của Cloudflare khi máy chủ vẫn đang chạy) sẽ mua lần hai nếu không có nó.
Tiền mua proxy chỉ lấy từ SỐ DƯ VÍ. Không đủ → 402, kèm needed và available.
Dùng `connection` (ip:port:user:pass) để đưa thẳng cho khách của bạn — đó là định dạng mọi phần mềm proxy nhận.
dedicated cho biết IP dùng RIÊNG hay dùng CHUNG. Lấy từ sản phẩm đã mua, và đáng hiển thị cho khách của bạn: nó quyết định việc uy tín IP có bị hành vi người khác ảnh hưởng hay không.
username / password là TÙY CHỌN, đặt sẵn cho cả lô. Bỏ trống thì hệ thống tự sinh. Tên: 4-32 ký tự; mật khẩu: 6-64 ký tự; cả hai CHỈ gồm chữ không dấu, số và gạch dưới (_) — ký tự khác bị từ chối với lỗi 400 trước khi trừ tiền.
Mua nhiều proxy cùng một username: các proxy cùng lô trên cùng máy chủ dùng CHUNG tên đó (cùng mật khẩu). Trên một máy, một tên chỉ đi với một mật khẩu — nên nếu tên đã được dùng với mật khẩu khác (người khác, hoặc lô trước của chính bạn, kể cả khi bạn bỏ trống password để hệ thống tự sinh) thì hệ thống đặt tên_2, tên_3… LUÔN đọc username của TỪNG phần tử trong `proxies`, đừng giả định cả lô mang đúng tên bạn gửi.
Nếu giao thất bại chắc chắn (không phải "chưa rõ"), hệ thống hoàn tiền NGAY và trả 503 kèm refunded: true — bạn không phải làm gì thêm.
GIAO THIẾU: khi máy chủ proxy hết chỗ giữa đơn, đơn có thể chỉ giao được một phần (partial = true, fulfilled < requested). Phần thiếu SẼ KHÔNG về sau — đã được hoàn tự động vào ví theo đúng tỉ lệ: refunded_vnd là số đã hoàn, charged_vnd là số thật còn bị trừ. Đọc fulfilled và proxies, đừng giả định đủ requested.
400
sản phẩm không hợp lệ, số ngày ngoài khoảng, số lượng vượt max_quantity
402
insufficient_balance — số dư ví không đủ (available chỉ tính số dư thật)
403
kyc_required — tài khoản chưa xác minh danh tính
409
order_already_charged (kèm order_no) — đơn đó đã trừ tiền từ trước, hệ thống không trừ lần hai, không làm gì thêm; đừng gọi lại, liên hệ hỗ trợ kèm order_no
429
rate_limited — quá 20 thao tác proxy/phút (dùng chung hạn mức với thao tác trên portal)
503
proxy_unavailable — tạm thời không bán được, thử lại sau
GET
/api/v1/proxy
mới
Chép
Danh sách proxy của tài khoản. LUÔN phân trang: mặc định limit=50, tối đa 500.

Response
Chép
{
  "proxies": [ /* như phần tử trong POST /api/v1/proxy */ ],
  "total": 412, "limit": 50, "offset": 0, "has_more": true
}
Khác GET /api/v1/vps: endpoint này phân trang MẶC ĐỊNH. Một đại lý giữ vài nghìn proxy là chuyện bình thường, nên trả hết trong một response là thứ sớm muộn cũng vỡ.
Lọc: ?status=active|expired|deleted · ?type=http|socks5 · ?q=<IP, tên đăng nhập hoặc ghi chú>
status đã TÍNH CẢ hạn dùng: proxy quá hạn hiện expired.
Muốn lấy toàn bộ một lần thì dùng GET /api/v1/proxy/export.
GET
/api/v1/proxy/{id}
mới
Chép
Chi tiết một proxy, kèm tên đăng nhập và mật khẩu.

Dùng để kiểm tra kết quả của một lệnh đang ở trạng thái pending: khi proxy đã có thật, nó xuất hiện ở đây và ở danh sách.
GET
/api/v1/proxy/export
mới
Chép
Tải toàn bộ proxy đang chạy dạng ip:port:user:pass, mỗi dòng một proxy.

Response
Chép
103.166.20.14:30012:u82013:s3cr3t
103.166.20.15:30013:u82014:s3cr3t2
Trả text/plain (không phải JSON), kết thúc dòng bằng CRLF.
Luôn đầy đủ: endpoint tự đọc hết các trang, không cắt ở 500 dòng.
Chỉ gồm proxy đang chạy — proxy hết hạn không nằm trong file.
POST
/api/v1/proxy/{id}/renew
mới
Chép
Gia hạn thêm số ngày. Trừ tiền ngay.

Request body
Chép
{ "days": 30 }
Response
Chép
{ "id": "a91c…", "state": "renewed", "days": 30, "expires_at": "2026-11-19 09:15", "days_left": 60 }
🚨 BẮT BUỘC gửi Idempotency-Key ở endpoint này: gọi lại cùng khoá trả đúng kết quả lần đầu, còn một lần thử lại tự động KHÔNG có khoá của thư viện HTTP sẽ gia hạn LẦN HAI: trừ tiền hai lần và đẩy hạn dùng đi gấp đôi số ngày bạn trả.
202 state=pending KÈM charged_vnd: đã gia hạn (đã trừ đúng charged_vnd) nhưng chưa đọc lại được hạn mới. Bạn không được gọi lại — đọc GET /api/v1/proxy/{id}.
🚨 Hiếm (sự cố hệ thống lúc trừ ví): 202 state=pending KHÔNG có charged_vnd, kèm message = CHƯA RÕ đã trừ tiền và gia hạn chưa, không có webhook tự tới. Vẫn KHÔNG gọi lại; liên hệ hỗ trợ kèm id proxy để được đối chiếu.
Số ngày phải nằm trong min_days…max_days của sản phẩm, và phải có bậc giá tương ứng.
Gia hạn một proxy ĐÃ hết hạn thì hạn mới tính từ lúc gia hạn, không phải nối vào ngày đã qua.
400
số ngày không hợp lệ · price_not_configured nếu không có bậc giá cho số ngày đó
402
số dư ví không đủ
404
proxy không tồn tại hoặc không thuộc tài khoản của key
PATCH
/api/v1/proxy/{id}/credentials
mới
Chép
Đổi tên đăng nhập / mật khẩu. Miễn phí.

Request body
Chép
{ "username": "khach01", "password": "MatKhauMoi123" }
Response
Chép
{ "id": "a91c…", "username": "khach01_2", "password": "MatKhauMoi123",
  "connection": "103.166.20.14:30012:khach01_2:MatKhauMoi123",
  "warning": "Tên đăng nhập \"khach01\" đã có người dùng trên máy proxy này — đã dùng \"khach01_2\"" }
Hãy dùng `username` TRONG RESPONSE, không phải cái bạn gửi đi. Tên đã có người khác dùng trên cùng máy chủ (hoặc chính bạn dùng với mật khẩu khác — một tên trên một máy chỉ có một mật khẩu) thì hệ thống đặt tên_2, tên_3… và nói trong `warning` — ví dụ trên gửi "khach01" và nhận về "khach01_2". Lưu lại cái bạn gửi là đưa cho khách một tài khoản không đăng nhập được.
Bỏ trống một trường nghĩa là giữ nguyên trường đó.
Tên đăng nhập: 4-32 ký tự. Mật khẩu: 6-64 ký tự. Cả hai CHỈ gồm chữ không dấu, số và gạch dưới (_).
Máy chủ proxy áp thay đổi trong vài giây. Nếu máy không xác nhận kịp, thay đổi được trả lại như cũ và API trả lỗi kèm message — chưa đổi gì, thử lại sau ít phút.
`warning` chỉ có khi cần đọc. Ngoài ca đổi tên ở trên, hiếm khi máy chủ proxy không xác nhận kịp mà cũng không trả lại được: vẫn 200, thông tin MỚI trong body đã lưu, `warning` = "Máy proxy đang áp thông tin mới, vui lòng chờ vài phút trước khi dùng." — chờ vài phút rồi mới đưa cho khách của bạn.
PATCH
/api/v1/proxy/{id}/type
mới
Chép
Đổi giao thức HTTP ⇄ SOCKS5. CÓ PHÍ — phí áp cho tài khoản của bạn (theo nhóm giá).

Request body
Chép
{ "type": "socks5" }
Response
Chép
{ "id": "a91c…", "state": "changed", "type": "socks5" }
Phí trừ ngay khi gọi. Xem trước ở type_change_fee_vnd trong /proxy/products — đó là phí áp cho TÀI KHOẢN của bạn (theo nhóm giá), không phải giá niêm yết chung (0 = miễn phí).
Giống gia hạn: hãy gửi Idempotency-Key, và không bao giờ gọi lại khi nhận 202 pending. 202 KÈM charged_vnd = đã trừ phí, việc đổi chưa xác nhận xong — đọc GET /api/v1/proxy/{id}. Hiếm (sự cố hệ thống lúc trừ phí): 202 pending KHÔNG có charged_vnd, kèm message = CHƯA RÕ đã trừ phí và đổi chưa — liên hệ hỗ trợ kèm id proxy.
Máy chủ proxy không xác nhận kịp thì giao thức được trả lại như cũ, phí đã hoàn vào ví, API trả lỗi kèm message — thử lại sau ít phút.
409 proxy_state_invalid nếu proxy đã ở đúng giao thức đó — kiểm tra trước để khỏi tốn một lượt gọi.
PATCH
/api/v1/proxy/{id}/auto-renew
mới
Chép
Bật / tắt tự động gia hạn. Không tính tiền lúc gọi.

Request body
Chép
{ "on": true }
Response
Chép
{ "id": "a91c…", "auto_renew": true }
Khi bật, hệ thống sẽ TỰ TRỪ VÍ để gia hạn trước lúc proxy hết hạn — không cần request nào của bạn. Số ngày gia hạn bằng số ngày lần mua gần nhất, theo giá tại thời điểm gia hạn.
Mỗi lần tự gia hạn đều bắn webhook proxy.renewed với auto = true và charged_vnd là số đã trừ. Nếu hệ thống của bạn đối soát tiền, hãy lắng nghe sự kiện này — đây là khoản chi duy nhất không đi kèm một lệnh gọi API nào của bạn.
Số dư ví không đủ lúc tự gia hạn: không trừ gì, bạn nhận webhook proxy.renew_failed (reason = insufficient_balance, needed_vnd = số cần trừ, expires_at = hạn hiện tại, days = số ngày sẽ gia hạn) — MỘT lần cho mỗi mốc hạn, không lặp mỗi giờ. Hệ thống vẫn thử lại mỗi giờ (từ 12 giờ trước hạn tới hết thời gian giữ sau hạn): nạp đủ tiền là lần thử sau gia hạn được và bạn nhận proxy.renewed; không nạp thì proxy hết hạn như thường (proxy.expired).
Với key sandbox cờ được lưu và trả về như thật, nhưng sandbox không có tiến trình tự gia hạn nên không bao giờ có proxy.renewed / proxy.renew_failed từ cờ này.
POST
/api/v1/proxy/{id}/check
mới
Chép
Kiểm tra proxy đang sống hay chết — từ máy chủ CloudNest. Không tính tiền.

Response
Chép
{ "check": { "ok": true, "code": "ok", "message": "Proxy hoạt động bình thường.", "latency_ms": 184, "exit_ip": "103.x.x.x", "checked_at": "2026-10-13 10:32" } }
Máy chủ CloudNest kết nối tới proxy bằng chính user/pass của nó rồi đi qua proxy mở một kết nối HTTPS ra Internet. Kết quả nói về đường đi TỪ MÁY CHỦ CLOUDNEST: báo sống mà khách của bạn không vào được thì lỗi nằm phía khách (chọn nhầm HTTP/SOCKS5, mạng chặn…).
code để rẽ nhánh: ok · timeout · refused · unreachable · auth_failed · wrong_type (proxy chạy giao thức khác — message nói giao thức đúng) · protocol_error · target_failed (proxy không ra được Internet). message là câu cho người đọc, có thể đổi chữ.
Hệ thống TỰ kiểm tra mọi proxy đang chạy mỗi 30 phút: kết quả gần nhất luôn có trong trường check của GET /api/v1/proxy/{id}, và health = healthy | unhealthy (hỏng 2 lần liên tiếp) | unknown (chưa kiểm tra). Không cần gọi endpoint này theo lịch.
Gọi lại cùng một proxy trong 10 giây trả lại kết quả vừa có. Tối đa 20 lượt kiểm tra mỗi phút; cần key có quyền ghi. 409 proxy_state_invalid nếu proxy đã hết hạn / đã xoá; 503 check_unavailable nếu chính máy chủ kiểm tra tạm mất Internet (chưa kết luận được — thử lại sau).
# P45 – Hướng dẫn chuẩn bị triển khai SMM live (chưa nghiệm thu)

## Điều kiện phải có trước khi cho phép tiền thật

1. Tạo backup đầy đủ MongoDB và thử restore. Mọi dịch vụ cũ dùng ví VNHOST phải được kiểm tra để không tiêu thụ `reservedMoney` của SMM; dữ liệu ví phải là VND integer, có thể so sánh và cập nhật atomically.
2. Cấu hình `MONGODB_URI` của một **replica set** production, `JWT_SECRET`, `ENCRYPTION_KEY`, hostname NCC trong `SMM_PROVIDER_HOST_ALLOWLIST`, nhà cung cấp enabled và API key mã hóa thông qua giao diện Admin. Không commit `.env`.
3. Kiểm tra các unique index đang tồn tại trên `smm_orders(userId,clientIdempotencyKey)` và `smm_wallet_operations(businessKey)`. Khi đã backup, đặt `SMM_P45_INDEX_ACK=BACKUP_CONFIRMED_P45` rồi chạy `npm run smm:live:prepare-indexes` để tạo unique index `smm_live_dispatches(orderId)` (script từ chối nếu thiếu index nền tảng hoặc không phải replica set).
4. Tạo `SMM_LIVE_WORKER_SECRET` bằng random base64url hoặc hex dài >= 32, lưu trong secret manager. Đặt các biến `SMM_MODE=live`, `SMM_CHECKOUT_ENABLED=true`, `SMM_LIVE_SEND_ENABLED=true`, `SMM_PROVIDER_HOST_ALLOWLIST` đúng host thực tế.
5. Thiết lập **cron ngoài ứng dụng** gọi POST `/api/internal/smm/live-dispatch` với `Authorization: Bearer <secret>` đều đặn; mỗi lần chỉ xử lý 1 outbox item. Không gửi bí mật trong URL hay log.
6. Chạy `npm ci --include=dev`, `npm run test:smm:offline`, `npm run test:marketplace`, `npx next typegen`, `npm run typecheck`, `npm run lint`, `npm run build`; chạy các bài kiểm thử MongoDB live P45 và NCC sandbox ở một cấu hình thật trước khi chuyển tải production.
7. Xác nhận trên một đơn thật có giá trị rất nhỏ: số dư khả dụng giảm do RESERVE; NCC trả ID thật; CAPTURE trừ đúng 1 lần; `LogBalance` và `SmmWalletOperation` đúng; thử lặp request, timeout, lỗi DB và nhiều worker cạnh tranh. Không sử dụng đơn thật nếu chưa đạt những bài này.

## Quy tắc lỗi và bảo toàn tài chính

- Mỗi idempotency key chỉ có thể tạo 1 order và 1 send-intent trên MongoDB. Trường hợp client timeout nên gửi lại **cùng** key và cùng tham số, không tự tạo key khác.
- Worker claim trước HTTP POST. Nếu ứng dụng crash sau claim, **không gửi lại** cho NCC cho đến khi xác minh thủ công, để tránh đặt đơn hai lần.
- NCC trả `order` hợp lệ: lưu ID, sau đó mới CAPTURE. Nếu crash sau khi lưu ID, bước quyết toán nội bộ có thể chạy lại mà **không gửi lại NCC**.
- NCC trả error, JSON lỗi, timeout hoặc mất mạng: đánh dấu UNKNOWN (nếu kịp ghi) và **giữ tiền**, không tự động hoàn và không gửi lại. Admin phải đối soát NCC và bằng chứng trước khi can thiệp.
- Trong trường hợp API worker lỗi trước khi lưu UNKNOWN, CLAIMED giữ nguyên để điều tra; có thể xảy ra sự cố nếu worker không chạy hoặc kết nối bị ngắt, cần giám sát outbox và cảnh báo claim bị treo.
- Chưa có luồng giải quyết UNKNOWN/hoàn tiền live đã nghiệm thu. **Đây là một blocker cho production launch**, không thể bỏ qua chỉ bằng biến .env.

## Giới hạn chưa hoàn thành trong P45 bước 1

- API NCC `cancel/refill` đã có adapter gửi request thật nhưng chưa nối với kiểm soát hậu mãi/tiền, vì thế chưa có API công khai cho hai lệnh này.
- C02 sync danh mục có transaction hỗ trợ ở P44 nhưng chỉ được xem là nghiệm thu khi chạy với API NCC thật và giá vốn; giá/phiếu giảm giá chưa quyết toán tại checkout live.
- C06 đối soát status hiện có guard `checkout=false` từ P44; cần thay bằng luồng status live có audit để hoàn tất đơn hoặc refund.
- Các chức năng A01–A12/X02–X08 phải kiểm tra riêng, hiện chưa thể gọi là vận hành thật.
- Hệ thống cần kiểm thử thực tế NCC và **kiểm toán toàn bộ các đường ghi ví khác của VNHOST**, không chỉ các bài kiểm thử synthetic P44.
- Thời điểm lập P45 bước 1 chưa thể chứng nhận 29/29 production-ready.

## Upload repository

ZIP chứa `.env` theo yêu cầu. Khi upload source lên GitHub, **không upload `.env`** (không copy cùng mã vào `git add -f`), giữ nó chỉ trên máy triển khai. Preflight của repository cố ý báo FAIL khi thấy `.env`; thực hiện preflight trên bản mã nguồn đã loại bỏ `.env`.

## P45 bước 2: quan sát trạng thái NCC khi đang bật checkout

- Sau backup và nghiệm thu migration, chạy lại `npm run smm:live:prepare-indexes` (ACK `BACKUP_CONFIRMED_P45`) để có unique index `smm_provider_observations(orderId,observationHash)`. Không tạo index tự động trong một request mua hàng.
- Đặt `SMM_LIVE_STATUS_POLL_ENABLED=true`, tạo `SMM_LIVE_STATUS_WORKER_SECRET` riêng ít nhất 32 ký tự trong secret manager. Không dùng lại khóa worker tạo đơn, khóa JWT hoặc khóa NCC.
- Thiết lập cron bên ngoài gửi `POST /api/internal/smm/live-status` với `Authorization: Bearer <status-secret>`; mỗi lần xử lý tối đa 5 đơn. Chỉ các đơn đã CAPTURE, có NCC ID và outbox `SETTLED` mới được đọc.
- Trên bảng Admin `/adminPanel/smm/reconciliation`: xem trạng thái, lịch sử NCC và hàng đợi ngoại lệ CLAIMED/UNKNOWN/UPSTREAM_ACCEPTED. Quyền `orders.read` hoặc `orders.review` được kiểm tra server-side; quyền đọc không cho phép hoàn tiền hoặc gọi lại `add`.
- `COMPLETED`, `PARTIAL`, `CANCELED`, `FAILED` hoặc `UNKNOWN` đều bị chuyển sang **cần đối soát thủ công**, không tự sửa `SmmOrder.status`, ví, `LogBalance` hay `SmmWalletOperation`.
- Lệnh `add` chưa rõ kết quả **không tự thử lại**. Hoàn tiền, hủy, refill thật và quyết toán kết quả cuối của NCC chưa đủ điều kiện nghiệm thu ở P45.2.
- Không sử dụng production khi các khóa deployment vẫn để trống, chưa chạy CI typecheck/build hoặc chưa thử NCC thật. `.env` trong ZIP chỉ chứa placeholder cho secrets.

## P45 bước 3: quyết định UNKNOWN thật, hai người duyệt

1. Kiểm tra NCC độc lập: xác nhận cụ thể NCC **đã tiếp nhận mã đơn nào** hoặc **xác nhận chắc chắn NCC không tạo đơn**. Một timeout/HTTP 5xx/thiếu đơn trong UI NCC KHÔNG đủ để giải phóng tiền.
2. Backup MongoDB, kiểm tra restore, chạy migration `npm run smm:live:prepare-indexes` trên replica set với ACK; cần unique indexes `smm_live_reviews(orderId)` và `smm_orders(providerId,upstreamOrderId)` partial. Không nên tự động tạo index trong request người dùng.
3. `SMM_LIVE_UNKNOWN_REVIEW_ENABLED=true` chỉ mở giao diện/hàm đối soát; mọi phê duyệt còn yêu cầu hai tài khoản `admin=1` khác nhau có quyền `orders.review`, giữ tiền thật và các chứng cứ worker đủ tuổi.
4. Admin A tạo proposal từ hồ sơ NCC: `PROVIDER_ACCEPTED` với mã đơn NCC, hoặc `NO_UPSTREAM_ORDER` với xác nhận NCC không tạo đơn. Admin B đăng nhập tài khoản khác và phê duyệt chính xác cùng hồ sơ trên `/adminPanel/smm/reconciliation`.
5. Nếu `PROVIDER_ACCEPTED`, tiếp tục chạy worker `/api/internal/smm/live-dispatch` để làm CAPTURE **nội bộ**. Không gửi add NCC lần nữa. Nếu `NO_UPSTREAM_ORDER`, transaction giải phóng khoản giữ `reservedMoney`, không thay đổi `User.money` và ghi RELEASE.
6. **Chưa triển khai** hoàn tiền sau CAPTURE theo trạng thái CANCELED/PARTIAL/FAILED. Điều này vẫn là blocker trước khi bật toàn bộ thanh toán production.

## P45 bước 4: hoàn tiền sau CAPTURE có kiểm toán

- Sao lưu và thử restore production replica set, sau đó chạy lại migration `npm run smm:live:prepare-indexes` với `SMM_P45_INDEX_ACK=BACKUP_CONFIRMED_P45`, kiểm tra unique index `smm_live_terminal_reviews(orderId)`.
- `SMM_LIVE_TERMINAL_SETTLEMENT_ENABLED=true` chỉ cho phép thủ tục hai admin; **không** mở thanh toán nếu MongoDB, NCC, wallet, LogBalance chưa qua staging và kiểm tra CVE.
- Chạy poll NCC live để tạo `SmmProviderObservation` với trạng thái cuối có `decision=REVIEW`. Lưu mã hồ sơ NCC chính thức xác nhận kết quả và **số tiền NCC đã hoàn**; không chấp nhận timeout/thiếu kết quả làm bằng chứng.
- Vào `/adminPanel/smm/reconciliation`, chọn observation cuối, nhập số tiền VND hoàn, mã hồ sơ NCC; Admin A tạo proposal. Admin B bằng tài khoản khác xác nhận chính xác cùng observation, số tiền và hồ sơ. Nếu khác một trong các trường, từ chối.
- `COMPLETED` yêu cầu refund=0; `PARTIAL` yêu cầu 0 < refund < chargedVnd; `CANCELED`/`FAILED` yêu cầu refund=chargedVnd. Nếu NCC trả thiếu hoặc chính sách thực tế khác, không tự hoàn theo lối tắt: điều tra nghiệp vụ độc lập và xử lý rủi ro doanh nghiệp.
- Trong snapshot transaction: xác nhận RESERVE/CAPTURE duy nhất, LogBalance CAPTURE duy nhất và đúng số, outbox SETTLED, reservation consumed; sau đó mới `$inc User.money`, insert REFUND operation, insert LogBalance REFUND và đổi trạng thái order/review. Rollback toàn transaction nếu bất kỳ bước nào lỗi.
- Không tự hoàn tiền cho `UNKNOWN` hay chấp nhận một khoản refund thứ hai; không cho người dùng gửi lại `add` trên đơn bị treo.
- **Bắt buộc** kiểm thử mức DB thật: hai admin cạnh tranh, failpoint rollback sau `$inc` và trước `LogBalance`, kiểm toán log thực trước/sau, đối chiếu số dư NCC. Các kiểm thử pure/static không chứng minh được các điều kiện này.


## P45 bước 5: CANCEL/REFILL LIVE, gửi một lần và kiểm thử transaction tách biệt

- Giao diện Admin `/adminPanel/smm/aftercare` và API chỉ cho duyệt `APPROVED` khi `SMM_MODE=live`, `SMM_CHECKOUT_ENABLED=true`, `SMM_LIVE_SEND_ENABLED=true`, `SMM_AFTERCARE_REQUESTS_ENABLED=true` và **`SMM_LIVE_AFTERCARE_ENABLED=true`**, cùng secret worker và allowlist hợp lệ. `DECLINED` không gửi NCC.
- Trước khi cho phép các yêu cầu thật, backup và thử restore MongoDB replica set. Chạy migration `npm run smm:live:prepare-indexes` với `SMM_P45_INDEX_ACK=BACKUP_CONFIRMED_P45`. Migration tạo 2 unique index quan trọng: `smm_live_aftercare_dispatches(requestId)` và `(orderId,kind)`. Chốt thứ hai cố ý chỉ cho tối đa **một** yêu cầu CANCEL và **một** REFILL gửi NCC trên từng đơn; các trường hợp refill nhiều lần sẽ cần quy trình riêng sau khi đối chiếu NCC.
- Quản trị viên có quyền `aftercare.review` chỉ được duyệt khi request còn `PENDING`, đơn live đã có mã NCC hợp lệ, outbox `smm_live_dispatches` ở `SETTLED`, service còn hỗ trợ thao tác và trạng thái đơn vẫn đủ điều kiện. **Duyệt + tạo outbox** là một transaction; không gọi NCC bên trong transaction.
- Cấu hình cron ngoài ứng dụng gọi **POST** `/api/internal/smm/live-aftercare` với `Authorization: Bearer <SMM_LIVE_WORKER_SECRET>` (không đưa token vào URL). Cron xử lý tối đa một phiếu `PENDING` trong mỗi lần chạy. Worker lưu `CLAIMED` trước khi gửi lệnh NCC và chỉ ghi `ACKNOWLEDGED` khi NCC trả trường `cancel`/`refill` có ID số dương rõ ràng.
- HTTP lỗi, timeout, NCC trả `error` hoặc phản hồi không hợp lệ → `UNKNOWN`. Nếu crash sau `CLAIMED` thì phiếu còn `CLAIMED`. **KHÔNG tự gửi lại** các phiếu `CLAIMED`/`UNKNOWN`, kể cả khi nhân viên nhấn duyệt lại. Phải đối soát với NCC trước mọi thao tác thủ công.
- `ACKNOWLEDGED` chỉ có nghĩa NCC **nhận yêu cầu**. Nó không chứng minh NCC đã hủy đơn, đã hoàn tiền hoặc hoàn thành refill. Kiểm tra NCC thật và nhật ký STATUS sau đó; hoàn tiền khách hàng chỉ đi qua luồng terminal review hai-admin riêng, có chứng cứ và giao dịch ví.
- Kiểm thử MongoDB: bước P45.5 thêm `npm run smm:ci:live-aftercare` vào GitHub Actions, chạy trên MongoDB `rs0` localhost, DB **`vnhost_smm_p45_aftercare_ci`** và fixture giả. Bài test kiểm tra commit outbox, không duyệt trùng, rollback khi đơn có cùng loại phiếu, DECLINED không gửi NCC và ví không đổi. Script từ chối URI khác hoặc thiếu ACK; KHÔNG gọi HTTP NCC. **Cần nhập ZIP lên GitHub và chờ CI PASS để xác nhận**, không dùng kết quả kiểm thử MongoDB QA P44 để thay thế.
- Bộ nguồn có sẵn `.env` nhưng không chứa API key hoặc bí mật thực. Trong repository chỉ giữ `.env.example`, dùng secret manager/cấu hình riêng trên máy triển khai. Không vận hành giao dịch live chỉ bằng cách thay `false` thành `true` nếu chưa thiết lập NCC, replica set, cron, CI và migration.

## Tình trạng nghiệm thu sau bước 5

Chức năng cancel/refill được **nối mã gọi NCC thật**, nhưng chưa có kết quả thực địa trên NCC, CI production build của P45.5, kiểm thử failpoint rollback trên MongoDB live hay đối chiếu tài chính toàn hệ thống. Những tính năng còn lại trong 29 hạng mục cũng chưa được nghiệm thu đầy đủ. Giữ kết quả **0/29 production sign-off**, không tuyên bố dịch vụ đã hoạt động với tiền thật.

## P45 bước 6: API đại lý đặt đơn thật có scope tách biệt

- Chỉ sau khi xác minh tiền thật/replica set/index và cron live, đặt `SMM_V2_WRITE_API_ENABLED=true` cùng `SMM_V2_MAX_ORDER_VND=<hạn mức VND mỗi đơn>` trong secret manager. Cờ này độc lập với SMM website checkout và không cấp quyền tự động cho khóa đại lý cũ.
- Khi tạo **khóa mới** trên `/smm/api`, người dùng chủ động chọn `orders.write`, điền 1–10 địa chỉ IP máy chủ đại lý tin cậy. Reverse proxy phải ghi đè `cf-connecting-ip` hoặc `x-real-ip`, cấu hình `SMM_TRUSTED_CLIENT_IP_HEADER`; không tin header do client tự gửi. Khóa cũ bị thu hồi khi xoay.
- Đầu tiên gọi action `quote` để lấy `expected_total_vnd`, sau đó gọi action `add` với `request_id` duy nhất. HTTP 202 chỉ là **đã giữ tiền, xếp hàng**; không phải NCC đã thực hiện dịch vụ. Khi retry phải dùng lại cùng request ID và cùng request; khi có trạng thái UNKNOWN không tự sinh request ID mới.
- Vui lòng xem `docs/SMM_P45_V2_LIVE_API.md` để biết hợp đồng chính xác, mã HTTP, giới hạn tính năng và checklist trước khi cấp API cho reseller. Xem `docs/SMM_P45_WALLET_INTEROP_AUDIT.md` cho kiểm toán sơ bộ các đường ghi ví độc lập.
- **P45.6 chưa được nghiệm thu production**: phải chạy HTTP/MongoDB end-to-end, CI typecheck/build đúng mã P45.6, kiểm thử NCC thật và race đa dịch vụ trước khi bật khách hàng thực tế.

## P45.7 — bắt buộc kiểm soát hạn mức API theo ngày trước khi vận hành tiền thật

Cấu hình `SMM_V2_MAX_DAILY_VND` (mặc định `5000000` VND) độc lập với `SMM_V2_MAX_ORDER_VND`. Bộ đếm là tổng tiền các đơn **được giữ thành công** trên mỗi tài khoản trong ngày UTC, kể cả khi sau đó đã hoàn/hủy. Mỗi lệnh `add` trùng `request_id` không tăng thêm bộ đếm. MongoDB bắt buộc có unique index `smm_api_spend_windows(userId,dayStart)` và partial unique index `smm_orders(providerId,upstreamOrderId)`; thiếu một trong hai thì API ghi bị từ chối, không trừ ví. Chạy migration `scripts/smm-p45-create-live-indexes.ts --apply-indexes` sau backup, không chạy tự động. Chi tiết trong `docs/SMM_P45_STAGE7_WALLET_RACE_AND_API_QUOTA.md`.

Cổng CI bổ sung `smm:ci:wallet-interop` tạo tranh chấp có kiểm soát giữa `reserveLiveSmmOrder` và `deductCredit` (cùng `User.money`, `User.reservedMoney`). Cổng này **chưa được nghiệm thu chạy trên MongoDB** tại môi trường tạo ZIP. Không triển khai giao dịch thật chỉ vì offline tests đạt; vẫn phải xử lý npm security audit, CI build trên mã P45.7 và thử giao dịch NCC thật với chứng cứ đối soát.

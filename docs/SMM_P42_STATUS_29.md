# Trạng thái VNHOST + SMM sau P41

**Tổng cộng 29 chức năng: 29 có mã triển khai một phần, 0 chưa bắt đầu, 0 đã nghiệm thu 100%, 29 còn phải hoàn thiện/nghiệm thu.** Không đồng nhất “đã có code” với “đã hoàn thành”.

| Mã | Chức năng | Trạng thái và phụ thuộc nghiệm thu |
|---|---|---|
| C01 | NCC SMMv2 | Một phần; NCC sandbox và secrets thật chưa nghiệm thu |
| C02 | Đồng bộ dịch vụ | Một phần; đã viết transaction nguyên tử và smoke rollback, nhưng chưa chạy trên replica set staging |
| C03 | Giá/lợi nhuận | Một phần; đối chiếu giá vốn NCC thật chưa xong |
| C04 | Giao diện đặt đơn | Một phần; checkout production đang tắt |
| C05 | Thanh toán ví VNHOST | Một phần; P31 thêm kiểm tra định danh sổ ví QA; P32 siết duyệt UNKNOWN; P33 chặn hoàn tất/đọc lại nếu thiếu, trùng hoặc sai bút toán CAPTURE/RELEASE/REFUND; MongoDB staging và checkout thật chưa nghiệm thu |
| C06 | Đối soát và hoàn tiền | Một phần; P31 siết kiểm toán tiền; P32 chặn duyệt UNKNOWN nếu sai send-intent/worker; P33 xác minh chứng cứ ví/worker trước xử lý và khi đọc lại kết quả; status NCC/hoàn tiền thực chưa nghiệm thu; P29 có audit QA hậu mãi |
| C07 | Cancel và Refill | Một phần; P28 QA intent, P29 audit chỉ đọc; chưa gọi NCC thật |
| C08 | Quản lý đơn SMM | Một phần; workflow admin hoàn chỉnh chưa nghiệm thu |
| C09 | API SMMv2 đại lý | Một phần; chỉ đọc, chưa có add/cancel/refill thật |
| C10 | Báo cáo doanh thu/lợi nhuận | Một phần; giá vốn chưa quyết toán NCC |
| A01 | Lên lịch | Một phần; mới xem trước, chưa có worker thật |
| A02 | Dripfeed | Một phần; chưa có batch settlement |
| A03 | Bulk nhiều link | Một phần; chỉ xem trước |
| A04 | AI bình luận | Một phần; bản nháp, chưa test provider thật |
| A05 | Giá theo hạng khách | Một phần; checkout snapshot chưa nghiệm thu |
| A06 | AI chat | Một phần; chưa test AI thật |
| A07 | Thông báo Email/Telegram | Một phần; outbox chưa nối live |
| A08 | Coupon/Affiliate | Một phần; chưa consume và quyết toán live |
| A09 | Ticket nâng cao | Một phần; chưa nghiệm thu tích hợp Ticket/AI |
| A10 | Import dữ liệu cũ | Một phần; staging chưa chạy |
| A11 | Child Panel | Một phần; chưa cấp DNS/SSL/checkout tenant |
| A12 | Admin API | Một phần; chỉ ghi yêu cầu rà soát QA |
| X02 | Đa tiền tệ | Một phần; chủ yếu hiển thị trong SMM |
| X03 | Đa ngôn ngữ | Một phần; chỉ màn hình SMM chọn lọc |
| X04 | RBAC Admin | Một phần; chưa triển khai/kiểm chứng rộng toàn VNHOST |
| X05 | Bảo mật phiên | Một phần; chưa ngắt mọi WebSocket đang mở |
| X06 | Menu/theme động | Một phần; chỉ vùng SMM |
| X07 | Log/UTM | Một phần; TTL UTM, chưa dọn toàn hệ thống |
| X08 | Admin hỗ trợ khách | Một phần; chỉ xem khi đồng ý, chưa nghiệm thu DB/RBAC |

**P31:** Bộ kiểm toán QA tài chính (C05/C06) đối chiếu thêm orderId, userId, businessKey của từng bút toán, quyền sở hữu send-intent và hai admin, kiểm tra unique index (chỉ đọc), không đổi số nghiệm thu. C02 P30 vẫn chưa chạy staging rollback. P30 vẫn không mở gửi NCC thật hay giao dịch ví production.


**P32:** Bổ sung kiểm soát NGAY TRONG transaction duyệt UNKNOWN QA: xác thực chủ đơn/chủ ví/NCC, trạng thái worker kết thúc, dấu claim, thời điểm ghi kết quả và chưa có bút toán terminal. Lệnh duyệt lặp phải đối chiếu bút toán CAPTURE/RELEASE đã có, đúng người, đúng khoá và chỉ có một bút toán. Không mở NCC/checkout production. **Nghiệm thu vẫn 0/29.**


**P33:** Thêm fence trong transaction QA tại `qaSimulateSmmDispatchResult` cho cả xử lý lần đầu và kết quả idempotent: định danh đơn/chủ ví/NCC; một khoản RESERVE; không có CAPTURE/RELEASE/REFUND trước khi xử lý; bằng chứng CAPTURE/RELEASE hợp lệ khi lặp; hoàn tiền PARTIAL/CANCELED hợp lệ; dấu worker và thời điểm. Bổ sung smoke staging mới (chưa chạy MongoDB thật). Không có NCC HTTP, không bật thanh toán production. **Nghiệm thu 0/29.**


**P34:** Đã bổ sung fence tài chính cho bước cách ly worker QA `CLAIMED` bị treo; xác thực một RESERVE, không có CAPTURE/RELEASE/REFUND, đúng orderId/userId/providerId, dấu claim và thời điểm trong một transaction. Có công cụ staging chỉ đọc báo cáo worker treo và lệnh cách ly thủ công từng đơn, mặc định khóa. Chưa chạy MongoDB staging thật, NCC thật hoặc build toàn dự án. **Vẫn 0/29 nghiệm thu đầy đủ.**


## Bổ sung P35

P35 siết C05/C06: kiểm tra **toàn bộ sổ tiền** (một RESERVE, đúng chủ/đơn, không có dòng lạ) trước khi quyết toán UNKNOWN và chứng cứ REFUND/trạng thái ví khi lặp lại phê duyệt. **Chưa có thử nghiệm MongoDB staging thật hoặc NCC sandbox**, do đó **0/29 chức năng nghiệm thu đầy đủ**.

## Bổ sung P36

Đã bổ sung chốt kiểm tra **unique index thực tế, đầy đủ và không partial/sparse** trước giao dịch duyệt `UNKNOWN_UPSTREAM` (C05/C06), cùng fault injection sau khi ghi toàn bộ state trong transaction và staging smoke cho **3 admin: 1 đề xuất, 2 cạnh tranh phê duyệt**. Các thay đổi này mới được kiểm chứng bằng 276 kiểm thử SMM offline và 175 Marketplace; chưa chạy MongoDB replica set staging hay NCC sandbox. **Vẫn 29/29 có mã một phần, 0/29 nghiệm thu đầy đủ, 29 cần hoàn thiện/nghiệm thu.**


## Bổ sung P37 – Bài kiểm thử MongoDB replica set CI có thể chạy độc lập

P37 cung cấp một workflow GitHub Actions tạo **MongoDB replica set `rs0` trong container cục bộ**, dựng fixture QA hoàn toàn giả và chạy các kịch bản P24 (4 kết quả NCC giả), P26 (cạnh tranh giữ tiền và rollback), P36 (3 Admin cạnh tranh và rollback sau ghi sổ). Trước khi kết nối DB, script từ chối mọi URI không phải `127.0.0.1:27017/vnhost_smm_ci_staging`, chế độ production và thiếu ACK CI. Không cần dữ liệu hoặc khóa NCC production. Bài test được thiết kế chạy trong CI và **chưa có biên bản chạy GitHub Actions/MongoDB thật**.

**Tổng trạng thái giữ nguyên:** 29/29 có mã một phần; 0/29 nghiệm thu đầy đủ; 29/29 còn cần hoàn thiện/kiểm chứng.

## Bổ sung P38 – Kiểm toán CI toàn bộ từng đơn QA

P38 bổ sung logic thuần `auditSmmP38CiSnapshot` và nối vào bước cuối workflow P37. Bước này kiểm soát **từng** đơn, bút toán ví, khoản giữ, bản ghi gửi NCC, bằng chứng hai Admin, các bản ghi mồ côi, tổng số dư bị trừ và tổng số dư còn giữ trên database tổng hợp. Bộ thử gồm **297/297 SMM** và **175/175 Marketplace** đạt, nhưng chưa có kết quả workflow MongoDB chạy thật. Kết luận không đổi: **29/29 có mã một phần; 0/29 nghiệm thu đầy đủ; 29/29 cần hoàn thiện/nghiệm thu**.


## Bổ sung P39 – Đối soát độc lập `LogBalance` gốc VNHOST

P39 thêm bước kiểm toán thứ hai trong **cùng workflow MongoDB CI synthetic**. Sau khi P38 đối chiếu từng đơn, bút toán SMM và số dư, P39 đọc `LogBalance` của VNHOST để yêu cầu **đúng một bản ghi trừ tiền cho mỗi CAPTURE và đúng một bản ghi hoàn tiền cho mỗi REFUND**. Các log phải đúng chủ ví/đơn, đúng dấu tiền, `moneyBefore + moneyChange = moneyAfter` và tổng biến động bằng `money - initialMoney`. Phát hiện log mồ côi, trùng, sai định dạng hoặc log không dự kiến trong database CI. Các bản ghi QA thử nghiệm không bị sửa hoặc xóa.

**Kết quả tại môi trường soạn mã:** 309/309 kiểm thử SMM offline, 175/175 kiểm thử Marketplace, 1.138 TS/TSX qua quét cú pháp; helper TypeScript thuần đạt. **Chưa chạy MongoDB replica set thật, workflow GitHub Actions hay NCC sandbox** vì môi trường hiện không có Docker/MongoDB và dependencies đầy đủ.

**Giữ nguyên:** 29/29 có mã một phần; **0/29 hoàn thành và nghiệm thu đầy đủ**; 29/29 cần hoàn thiện/kiểm chứng. Không mở checkout production hay lệnh ghi NCC.


## Bổ sung P40 – Lịch sử số dư liên tục và artifact CI

P40 bổ sung kiểm toán **đường đi biến động số dư** từ số tiền đầu kỳ tới số tiền cuối kỳ của `LogBalance`, cùng negative control chỉ thao tác trên bản sao trong RAM. Đồng thời, workflow có thêm artifact lưu bằng chứng chạy MongoDB CI và job typecheck/build riêng. Lượt chạy ở môi trường hiện tại có **324/324 SMM offline**, **175/175 Marketplace**, **1.139 TS/TSX không lỗi parse**. Chưa có MongoDB thật, GitHub Actions PASS hoặc build được nghiệm thu.

**Không đổi:** 29/29 có mã một phần; **0/29 nghiệm thu 100%**; 29/29 còn hoàn thiện/kiểm chứng. Không mở thanh toán production hay gửi NCC.


## Bổ sung P41 – Cổng xác minh kết quả CI tổng hợp

P41 sửa `npm ci --include=dev` cho job build, bổ sung kiểm thử âm P38/P39 hoàn toàn trên bản sao RAM và một job kiểm chứng receipt P41 theo SHA/run/attempt **sau khi cả job MongoDB và job typecheck/build đều PASS**. Bộ kiểm thử nội bộ **333/333 SMM**, **175/175 Marketplace**, **1.140 file TS/TSX không lỗi parse**. **Chưa có kết quả MongoDB GitHub Actions chạy thật, build toàn ứng dụng hoặc NCC sandbox.** Số nghiệm thu **không đổi: 29/29 có code một phần, 0/29 nghiệm thu đầu-cuối, 29/29 cần hoàn thiện/nghiệm thu**. Không mở checkout production hay ghi NCC.

## Bổ sung P42 – Kiểm soát giao thức API đại lý C09

P42 siết xác minh đầu vào SMMv2 chỉ đọc, xử lý trùng/tham số lạ và `order` chứa nhiều ID, chuẩn hóa mã HTTP lỗi, tách quá giới hạn (429) và lỗi DB (503). Tài liệu đồng bộ định dạng khóa `smm_`+64 hex và giới hạn thực tế. Thay đổi mã được kiểm tra **343/343 SMM** và **175/175 Marketplace** ở mức unit/static, chưa qua API HTTP/MongoDB staging hoặc build toàn ứng dụng. Do đó **C09 vẫn một phần**, không có giao dịch NCC thật. **Tổng: 29/29 có mã một phần, 0/29 nghiệm thu đầy đủ, 29/29 còn cần hoàn thiện/kiểm chứng.**

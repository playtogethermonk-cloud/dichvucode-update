# P42 – Gia cố API đại lý SMMv2 chỉ đọc (C09)

**Nguồn:** ZIP P41 do người dùng cung cấp trong cuộc trò chuyện. Không dùng `.env` thật, không gọi NCC và không chỉnh trạng thái ví production.

## Khoảng trống xác định từ mã P41

1. Route `/api/v2` chỉ kiểm tra lặp hai tham số `key`, `action`; không từ chối tham số thừa với `services`/`balance`, và với `status` thì thiếu chốt kiểm tra các field lạ.
2. `parseSmmOrderIds` cho phép `order=id1,id2`; route sau đó chỉ trả kết quả cho phần tử đầu, không tuân thủ giao thức một đơn.
3. Nhánh catch luôn trả HTTP 200 ngay cả với lỗi form, xác thực và rate-limit; tài liệu mô tả các mã lỗi HTTP khác nhau, gây sai lệch tích hợp reseller.
4. Lỗi MongoDB trong bộ đếm tốc độ bị gom với lỗi vượt hạn mức thành 429, che giấu tình trạng hệ thống không sẵn sàng.
5. Tài liệu API cũ sai định dạng key, prefix, tên collection, cấu trúc chỉ số unique, rate limit và hỗ trợ CIDR.

## Thay đổi P42

- `src/lib/smm/api-contract.ts`: bổ sung `parseSmmV2ReadOnlyForm`, `isSmmV2FormContentType`, `classifySmmV2ReadOnlyError`; `parseSmmOrderIds` không nhận nhiều mã trong `order`.
- `src/app/api/v2/route.ts`: xác minh toàn bộ tên và số lượng trường trước DB/rate limit, kiểm soát UTF-8, phân loại lỗi HTTP và giấu thông điệp lỗi hệ thống. Tương thích các **phản hồi dữ liệu thành công** như P41; **mã HTTP lỗi thay đổi** từ 200 sang 400/401/403/429/503.
- `src/services/smm/api-key.service.ts`: xung đột unique index `11000` là 429; lỗi hệ thống bất ngờ chuyển thành 503 khi qua lớp phân loại công khai.
- `.github/workflows/smm-p37-ephemeral-replica-set.yml`: thay đổi route v2 cũng tự kích hoạt workflow SMM qua PR.
- `tests/smm-p42-api-v2-boundary.test.mjs`: 10 unit/static tests mới (key, action, Content-Type, status đơn/lô, duplicate, unknown field, rate-limit, mã lỗi và không lộ lỗi nội bộ). Cập nhật test tĩnh Phase 7 sang parser mới.
- `docs/SMM_API_V2_READONLY.md`: tái đối chiếu trực tiếp nguồn P42 thay cho chi tiết Phase 7 sai lệch.

## Kết quả đã kiểm chứng tại môi trường này

| Phép kiểm | Kết quả |
|---|---|
| Toàn bộ SMM offline tests | **343/343 PASS** |
| Marketplace unit tests | **175/175 PASS** |
| Marketplace static smoke | **PASS** |
| Parse-check 1.140 file TS/TSX | **0 lỗi parse**, không tương đương typecheck |
| `tsc --noEmit --strict ... src/lib/smm/api-contract.ts` | **PASS**, chỉ module thuần |
| Full app `npm ci`, `npm run typecheck`, `npm run build` | **Chưa chạy** vì thiếu app dependencies trong phiên |
| Test HTTP thật, MongoDB replica set, GitHub Actions/CI receipt | **Chưa chạy** |
| NCC sandbox, transaction/checkout production | **Không gọi / không bật** |

## Giới hạn quan trọng

- Không công bố C09 hoàn tất: API v2 vẫn chỉ đọc và dùng MongoDB ObjectId thay cho numeric aliases; chưa có `add`, `cancel`, `refill`, `refill_status`.
- `ipWhitelist` đang so khớp **IP nguyên văn**, không nhận CIDR; chỉ an toàn nếu proxy đã loại bỏ header từ client. Chưa có thử nghiệm xác thực thật khi xoay/revoke key đồng thời.
- Để nghiệm thu phải chạy HTTP integration staging, kiểm tra DB index rate limit thật, race cùng khóa, lỗi DB, 50 order thuộc nhiều user và các kiểm thử tính toán số dư/đối soát khác. Mã P42 chưa chứng minh production hoạt động.

**Tiến độ:** 29/29 chức năng đã có mã một phần; **0/29 đã nghiệm thu đầu-cuối**; **29/29 cần tiếp tục hoàn thiện/kiểm chứng**. Không mở tác vụ ghi NCC hay checkout thật.

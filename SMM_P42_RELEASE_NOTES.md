# P42 – VNHOST V4.5.4 × SMMPANEL2: API SMMv2 read-only request hardening

**Kế thừa nguyên vẹn P41** từ `VNHOST_V454_SMM_P41_VERIFIED_SYNTHETIC_CI_RELEASE_GATE_SAFE_SOURCE.zip`, ngoại trừ các file liệt kê trong `docs/SMM_PHASE42_CHANGED_FILES.md`. Không bật checkout production, không gửi tác vụ ghi NCC.

- Siết `POST /api/v2` theo hợp đồng action: đúng một `key`, `action`; không tham số lạ/trùng; `services` và `balance` không nhận order; `status` bắt buộc đúng một `order` (1 ID) hoặc `orders` (1–50 ID); tất cả được kiểm tra trước khi tra DB/tính lượt rate-limit.
- Sửa lỗi `order=<id1>,<id2>` từng được parse thành hai ID nhưng chỉ trả status của ID đầu.
- Bắt Content-Type form-urlencoded hợp lệ, giới hạn 8 KiB và UTF-8 chuẩn; lỗi khách trả 400, khóa/IP/tài khoản 401, action disabled 403, hết lượt 429, lỗi hệ thống 503, không leak lỗi DB hoặc thông tin nhạy cảm. Đây là **thay đổi tương thích ở mã HTTP lỗi**: một số phản hồi lỗi trước đây trả HTTP 200.
- Phân biệt xung đột unique key rate-limit (429) với mất kết nối hoặc lỗi MongoDB khác (503).
- Sửa tài liệu `SMM_API_V2_READONLY.md` lệch so với model và khóa thực tế; thêm đường dẫn API v2 trong đường kích hoạt CI của PR.
- Kiểm chứng tại phiên làm mã: **343/343 SMM offline PASS** (10 test P42 mới), **175/175 Marketplace PASS**, Marketplace static smoke PASS, **1.140 TS/TSX không có lỗi parse**, và `tsc --noEmit` chỉ cho module `api-contract.ts` PASS.
- **Chưa kiểm chứng**: chạy nguyên `npm ci`/full app typecheck/build; HTTP/MongoDB end-to-end; workflow GitHub Actions thật; NCC sandbox. Receipt P41 vẫn là **synthetic CI** và chưa có chứng cứ production.
- **Trạng thái 29 chức năng**: 29 đã có mã một phần, 0 được nghiệm thu đầy đủ, còn 29 mục phải hoàn thiện/kiểm chứng trước sản xuất.

Xem `docs/SMM_IMPLEMENTATION_PHASE42_PROGRESS.md`, `docs/SMM_API_V2_READONLY.md` và `docs/SMM_P42_STATUS_29.md`.

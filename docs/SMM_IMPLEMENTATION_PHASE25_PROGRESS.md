# P25 – Kiểm thử đối soát UNKNOWN 2 quản trị viên trên MongoDB staging

**Nguồn nền:** VNHOST V4.5.4 + SMM P24. **Ngày:** 2026-11-22. **Mục tiêu:** tăng khả năng nghiệm thu C05/C06 bằng một smoke test tích hợp có thể thực thi khi có staging độc lập. **Không có chức năng NCC live mới.**

## Thay đổi đã lập trình

| File | Chức năng |
|---|---|
| `scripts/smm-p25-unknown-review-smoke.ts` | Kịch bản tích hợp thật với MongoDB replica set staging: reserve, chuẩn bị 1 send-intent, timeout giả lập, đề xuất bởi Admin A, duyệt bởi Admin B, quyết toán 1 lần, audit ledger |
| `tests/smm-p25-unknown-review-smoke.test.mjs` | 6 bài test mới cho ranh giới khóa chức năng, quyền hai admin, bằng chứng sai, nhật ký vốn, lần duyệt trùng và ngăn nhập module QA từ public routes |
| `package.json` | Lệnh mới `npm run smm:smoke:unknown:staging` |

### Kịch bản tích hợp khi có staging

Cần **4 MongoDB ID thật của staging**: tài khoản khách QA, dịch vụ Default đang khả dụng có NCC mock, quản trị viên A, quản trị viên B. Hai admin phải khác nhau, `admin: 1`, không bị khóa. Tài khoản khách phải có đủ số dư thử nghiệm; phải tạo sẵn unique index trên order, wallet ops, attempt và review. `MONGODB_URI` phải trỏ tới **replica set staging riêng**; thông tin kết nối không đưa vào mã nguồn/ZIP.

```bash
export NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false
export SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT
export SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging
export SMM_P25_UNKNOWN_ACK=STAGING_DUAL_REVIEW_MUTATIONS_ARE_OK
# Đặt MONGODB_URI trong env ngoài dự án, KHÔNG commit
npm run smm:smoke:unknown:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID accepted
npm run smm:smoke:unknown:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID rejected
```

**Lưu ý quan trọng:** Đây là bài test **GHI dữ liệu và số dư QA staging**. Không chạy trên production; không tự dọn dữ liệu để giữ nguyên bằng chứng kế toán. Không cần có API NCC, không có request `add`, `cancel`, `refill` thực. Trước và sau test kiểm tra database bằng công cụ kiểm toán chỉ đọc của P23.

Các điều kiện bảo vệ:
- Bắt buộc `--execute`, ACK chính xác và đủ cờ staging trước khi kết nối.
- Hai tài khoản admin phải khác nhau; chỉ admin thực của VNHOST được duyệt.
- Bằng chứng sinh mã `QA-*` tổng hợp, không dùng dữ liệu NCC/khách hàng.
- Từ chối duyệt chính mình, bằng chứng không trùng hoặc đổi quyết định.
- Duyệt lặp và dự kiến gửi NCC lặp không được tạo thêm CAPTURE/RELEASE.
- `UNKNOWN_UPSTREAM` phải giữ khoản tiền chờ tới khi có hai người xác nhận; không tự retry NCC.
- Có kiểm toán sổ tiền, lần gửi, hồ sơ phê duyệt sau khi quyết toán.

## Kiểm tra đã thực thi trong phiên này

- **166/166** kiểm thử SMM (bao gồm 6/6 test P25 mới), đạt.
- **175/175** kiểm thử Marketplace, đạt.
- Marketplace static smoke, đạt.
- Quét cú pháp **1.116 TypeScript/TSX**, không phát hiện lỗi parse.
- **Chưa chạy bài smoke MongoDB P25** vì không có kết nối replica set staging và dependencies tại máy chạy.
- **Chưa chạy thành công `typecheck`/`next build` toàn hệ thống** do môi trường thiếu dependencies. Không nhầm kiểm tra cú pháp với typecheck.

## Giới hạn và tiến độ nghiệm thu

- P25 chỉ thêm khả năng kiểm tra end-to-end cho **luồng QA tổng hợp**; không triển khai worker gửi NCC thật, không chạy hoàn tiền production, không nối REST `add/cancel/refill` live.
- **29/29 chức năng có mã một phần; 0/29 đã nghiệm thu hoàn chỉnh; 29/29 còn cần hoàn thiện hoặc nghiệm thu.** Các trạng thái không thay đổi so với P24.
- Điều kiện để nghiệm thu C05/C06: môi trường staging replica set, unique index, chạy thành công các kịch bản chấp nhận, từ chối, timeout, đối soát hai người, race/rollback, sau đó tích hợp NCC giả lập qua HTTP trên staging; review bảo mật và `npm run typecheck && npm run build` đầy đủ.

**Bản ZIP P25 là mã phát triển, tuyệt đối không bật SMM checkout live hoặc triển khai thẳng production.**

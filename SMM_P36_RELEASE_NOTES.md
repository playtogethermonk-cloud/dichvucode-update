# VNHOST + SMMPANEL2 P36 — staging review race / rollback safeguards

Cập nhật từ P35. Tăng ràng buộc unique index ở MongoDB cho duyệt UNKNOWN hai Admin;
bổ sung fault injection rollback SAU toàn bộ ghi ví/đơn/intent/review và staging smoke
thử hai admin khác nhau duyệt đồng thời trên cả ACCEPTED và REJECTED.

**Mã phát triển, KHÔNG phải bản production.** Không bật SMM checkout hoặc gửi NCC.

- Unit/static: 276/276 SMM; 175/175 Marketplace; parse 1.134 file TS/TSX không lỗi.
- Typecheck/build toàn dự án: chưa đạt do thiếu dependencies.
- MongoDB replica set staging / NCC sandbox: chưa chạy.
- 29/29 có mã một phần, 0/29 nghiệm thu đầy đủ.

Xem `docs/SMM_IMPLEMENTATION_PHASE36_PROGRESS.md` để biết flags, lệnh chạy staging và giới hạn.

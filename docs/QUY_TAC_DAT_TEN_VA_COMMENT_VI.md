# Quy ước đặt tên và bình luận code VNHost

- `get` / `find` / `list`: đọc dữ liệu; không tự trừ tiền hay cập nhật kho.
- `create` / `set` / `update`: ghi dữ liệu; cần kiểm tra quyền và validate dữ liệu.
- `checkout`: thu tiền mua hàng; chỉ dùng luồng checkout Marketplace đã có.
- `settle`: quyết toán số tiền giữ; không đồng nghĩa chuyển khoản ngân hàng.
- `refund`: hoàn tiền theo sổ cái; phải chống hoàn tiền trùng.
- `withdrawal`: yêu cầu rút tiền Seller, do Admin duyệt và đánh dấu đã trả thủ công.
- `reservation`: giữ hàng tạm; luôn có hạn, điều kiện hủy và tình huống lô bị cách ly.
- `maintenance` / `worker`: chạy nền; cần chống chạy trùng trên nhiều node.
- `public` / `loggedProcedure`: chú ý sự khác nhau giữa xem công khai và tác vụ xác thực.
- `admin`: kiểm tra quyền Admin trước mọi thao tác tác động hệ thống.

## Chú thích nên viết ở đâu?

- Đầu **hàm quan trọng**: điều kiện đầu vào, tác dụng phụ, ràng buộc tiền/kho.
- Ngay trước thao tác **khó hiểu**: lý do kiểm tra hoặc điều kiện ngoại lệ.
- Trên **model/trường lạ**: đơn vị (VND, bps, ms), enum và vòng đời.
- Không chú thích quá chi tiết kiểu `// tăng i lên 1` hoặc diễn giải JSX thuần túy.

## Giữ tương thích

Không đổi tên export, import path, schema collection, tên field DB, route tRPC hoặc trạng thái đơn hàng chỉ để dịch sang tiếng Việt. Những tên này đã là hợp đồng giữa các module; việc đổi tên phải được xem là một refactor riêng có kiểm thử.

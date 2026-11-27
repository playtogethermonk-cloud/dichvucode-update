# Marketplace - Bổ sung nghiệp vụ 17/11/2026

Bản này kế thừa VNHost Marketplace UI gốc, các dịch vụ cũ và SEO Admin.

Bổ sung: giao hàng từng phần, đối soát số tiền theo phần đã giao, hoàn tiền tranh chấp một phần chưa quyết toán, tệp chat mã hóa có kiểm tra quyền, Flash Sale theo giảm giá thật, hoa hồng affiliate từ phí sàn, combo Seller qua checkout giỏ hàng, hồ sơ rủi ro và kháng nghị.

Các công tắc `chatAttachments`, `flashSales`, `marketplaceAffiliate`, `sellerBundles` mặc định TẮT. Đọc báo cáo đi kèm bên ngoài ZIP để biết giới hạn và quy trình staging.

**Chưa nghiệm thu build, typecheck và giao dịch thật.** Không triển khai đè production khi chưa có kết quả staging MongoDB replica set + kiểm tra các flow tiền.

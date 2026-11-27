# Tài liệu hướng dẫn sử dụng API Agency

> Nội dung được sắp xếp lại theo cấu trúc tài liệu gốc. Các endpoint và tham số được giữ theo PDF.

## Mục lục

1. [I. Kết nối API](#i-kết-nối-api)
2. [II. Chi tiết đại lý](#ii-chi-tiết-đại-lý)
3. [III. Lấy thông tin sản phẩm](#iii-lấy-thông-tin-sản-phẩm)
   - [1. Lấy danh sách sản phẩm](#1-lấy-danh-sách-sản-phẩm)
   - [2. Lấy danh sách hệ điều hành của hệ thống](#2-lấy-danh-sách-hệ-điều-hành-của-hệ-thống)
   - [3. Lấy danh sách thời gian thuê của hệ thống](#3-lấy-danh-sách-thời-gian-thuê-của-hệ-thống)
   - [4. Lấy danh sách bang (VPS US)](#4-lấy-danh-sách-bang-vps-us-của-hệ-thống)
4. [IV. Nạp tiền vào số dư tài khoản](#iv-nạp-tiền-vào-số-dư-tài-khoản)
5. [V. Giao dịch](#v-giao-dịch)
6. [VI. VPS VN](#vi-vps-vn)

---

## I. KẾT NỐI API

**Mô tả:**
- Để sử dụng được toàn bộ tính năng của bộ API, quý khách phải tiến hành kết nối
đến hệ thống để nhận mã kết nối
- Thông tin kết nối của Agency được đã cung cấp
- Mỗi 2h và 14h hàng ngày mã kết nối sẽ đổi 1 lần

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/get-token`
- **Method:** `POST`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**

**Cấu trúc Body**
```text
Tham số              Kiểu dữ liệu   Tính bắt buộc   Mô tả
api-username         string         có              Được cung cấp bởi Admin
api-app              string         có              Được cung cấp bởi Admin
api-secret           string         có              Được cung cấp bởi Admin
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"auth-token": mã kết nối
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

## II. Chi tiết đại lý

**Mô tả:**
- Lấy thông tin chi tiết của đại lý
- Gồm các thông tin như sau: thông tin đại lý, số dư tài khoản, tổng tiêu, tổng nạp,
tổng số dịch vụ,...

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/get-info`
- **Method:** `GET`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số              Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type         application/json   có
api-username         string             có              Được cung cấp bởi Admin
api-app              string             có              Được cung cấp bởi Admin
api-secret           string             có              Được cung cấp bởi Admin
auth-token           string             có              Được lấy từ “mục I”
```

**Cấu trúc Body**

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"message": "Lấy thông tin chi tiết đại lý thành công",
"data": {
"agency_name": Tên đại lý,
"total_service": Tổng số sản phẩm (kiểu dữ liệu: long),
"credit": Số dư tài khoản (kiểu dữ liệu: long),
"total_expenses": Tổng tiêu (kiểu dữ liệu: long),
"total_credit": Tổng nạp (kiểu dữ liệu: long),
"service": dữ liệu về tổng các dịch vụ
}
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

## III. Lấy thông tin sản phẩm

### 1. Lấy danh sách sản phẩm

**Mô tả:**
- Lấy thông tin chi tiết của đại lý
- Gồm các thông tin như sau: thông tin đại lý, số dư tài khoản, tổng tiêu, tổng nạp,
tổng số dịch vụ,...

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/get-product`
- **Method:** `GET`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số                Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type           application/json   có
api-username           string             có              Được cung cấp bởi Admin
api-app                string             có              Được cung cấp bởi Admin
api-secret             string             có              Được cung cấp bởi Admin
auth-token             string             có              Được lấy từ “mục I”
```

**Cấu trúc Body**

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"products": {} dữ liệu danh sách sản phẩm
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

### 2. Lấy danh sách hệ điều hành của hệ thống

**Mô tả:**
- Lấy thông tin hệ điều hành dành cho dịch vụ VPS VN

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/get-list-os`
- **Method:** `GET`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số             Kiểu dữ liệu       Tính bắt buộc     Mô tả
content-Type        application/json   có
api-username        string             có                Được cung cấp bởi Admin
api-app             string             có                Được cung cấp bởi Admin
api-secret          string             có                Được cung cấp bởi Admin
auth-token          string             có                Được lấy từ “mục I”
```

**Cấu trúc Body**

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"os-vps": {} dữ liệu danh sách hệ điều hành
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

### 3. Lấy danh sách thời gian thuê của hệ thống

**Mô tả:**
- Lấy thông tin thời gian thuê dành cho các dịch vụ và sản phẩm

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/get-list-billing-cycle`
- **Method:** `GET`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số             Kiểu dữ liệu       Tính bắt buộc    Mô tả
content-Type        application/json   có
api-username        string             có               Được cung cấp bởi Admin
api-app             string             có               Được cung cấp bởi Admin
api-secret          string             có               Được cung cấp bởi Admin
auth-token          string             có               Được lấy từ “mục I”
```

**Cấu trúc Body**

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"billing-cycle": {} dữ liệu danh sách thời gian thuê
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

### 4. Lấy danh sách bang (VPS US) của hệ thống

## IV. Nạp tiền vào số dư tài khoản

### 1. Lấy danh sách tài khoản

**Mô tả:**
- Lấy danh sách thông tin tài khoản của hệ thống

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/get-info-recharge`
- **Method:** `GET`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số             Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type        application/json   có
api-username        string             có              Được cung cấp bởi Admin
api-app             string             có              Được cung cấp bởi Admin
api-secret          string             có              Được cung cấp bởi Admin
auth-token          string             có              Được lấy từ “mục I”
```

**Cấu trúc Body**

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"limit": {
"min": Số tiền tối thiểu
"max": Hạn mức số dư tối đa của tài khoản
},
"bankings": {} dữ liệu danh sách các tài khoản của hệ thống
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

### 2. Yêu cầu nạp tiền vào số dư tài khoản

**Mô tả:**
- Yêu cầu nạp tiền vào số dư tài khoản
- Sau khi nhận được yêu cầu nạp tiền, hệ thống sẽ trả lại các thông tin bao gồm: Số
tiền, nội dung, thời gian thực hiện, mã QR code,...
- Sau khi yêu cầu nạp tiền, hệ thống sẽ gửi email thông tin yêu cầu nạp tiền
- Sau khi nạp tiền thành công, hệ thống sẽ gửi email thông báo nạp tiền thành công

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/request-recharge`
- **Method:** `POST`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số            Kiểu dữ liệu        Tính bắt buộc    Mô tả
content-Type       application/json    có
api-username       string              có               Được cung cấp bởi Admin
api-app            string              có               Được cung cấp bởi Admin
api-secret         string              có               Được cung cấp bởi Admin
auth-token         string              có               Được lấy từ “mục I”
```

**Cấu trúc Body**
```text
Tham số         Kiểu dữ liệu          Tính bắt buộc    Mô tả
amount          long                  có               Số tiền
bank-key        string                có               Được lấy từ “mục IV.1”
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"message": "Yêu cầu nạp tiền vào tài khoản đại lý thành công",
"payment_amount": Số tiền,
"payment_code": mã giao dịch (ghi vào nội dung),
"payment_time": Thời gian thực hiện,
"qr": Mã QR,
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

## V. Giao dịch

### 1. Lấy danh sách giao dịch

**Mô tả:**
- Lấy danh sách thông tin giao dịch của Agency
- Thông tin bao gồm: mã giao dịch, loại, số tiền, số dư trước, số dư sau, thời gian,
thông tin dịch vụ đặt hàng (nếu có),...

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/order/get-list-transaction`
- **Method:** `GET`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số              Kiểu dữ liệu       Tính bắt buộc    Mô tả
content-Type         application/json   có
api-username         string             có               Được cung cấp bởi Admin
api-app              string             có               Được cung cấp bởi Admin
api-secret           string             có               Được cung cấp bởi Admin
auth-token           string             có               Được lấy từ “mục I”
```

**Cấu trúc Body**

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"transactions": {} dữ liệu danh sách các giao dịch của Agency
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

### 2. Giao dịch tạo mới dịch vụ

**Mô tả:**
- Yêu cầu giao dịch tạo mới dịch vụ
- Sau khi nhận được yêu cầu tạo mới dịch vụ, hệ thống sẽ trả lại các thông tin bao
gồm: Số tiền, số dư sau thanh toán, danh sách dịch vụ...
- Sau khi tạo mới dịch vụ, hệ thống sẽ gửi email thông báo thanh toán tạo mới dịch vụ
- Lưu ý: Nếu số dư tài khoản không đủ, hệ thống sẽ trả về mã lỗi. Quý khách vui lòng
kiểm tra lại số dư tài khoản của mình trước khi thực hiện giao dịch.

**Hướng dẫn:**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/order/create-order`
- **Method:** `POST`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số         Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type    application/json   có
api-username    string             có              Được cung cấp bởi Admin
api-app         string             có              Được cung cấp bởi Admin
api-secret      string             có              Được cung cấp bởi Admin
auth-token      string             có              Được lấy từ “mục I”
```

**Cấu trúc Body**
```text
Tham số          Kiểu dữ liệu      Tính bắt buộc   Mô tả
product-id       long              có              Được lấy từ “mục III.1”
billing-cycle    string            có              Được lấy từ “mục III.3”
os               int               có              Được lấy từ “mục III.2”
quantity         int               có              Số lượng tạo mới dịch vụ (từ 1 đến
50)
addon-cpu        int               có              Addon CPU
addon-ram        int               có              Addon RAM
addon-disk       int               có              Addon DISK (số chia hết cho 10)
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"message": "",
"credit": Số dư sau thanh toán,
"total": Tổng tiền đơn hàng,
"data": trả về mảng danh sách dịch vụ mới
Data ví dụ
[
{
"vps-id": id của vps,
"date_create": ngày đặt hàng,
"next_due_date": ngày kết thúc,
"vps-status": "progressing" trạng thái vps,
"is-special": 1 trạng thái sản phẩm đặc biệt (không nâng cấp được),
"ip": "192.168.1.1",
"username": "username",
"password": "password"
}
]
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

## VI. VPS VN

### 1. Lấy danh sách VPS VN

**Mô tả:**
- Lấy danh sách thông tin VPS VN
- Thông tin bao gồm: vps-id, ip, username, password, cấu hình, trạng thái,...

**Hướng dẫn:**
- HTTP REQUEST
- **Endpoint:** `https://client.cloudnest.vn/api/agency/vps/get-list-vps`
- **Method:** `GET`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số                Kiểu dữ liệu          Tính bắt buộc   Mô tả
content-Type           application/json      có
api-username           string                có              Được cung cấp bởi Admin
api-app                string                có              Được cung cấp bởi Admin
api-secret             string                có              Được cung cấp bởi Admin
auth-token             string                có              Được lấy từ “mục I”
```

**Cấu trúc Body**
```text
Tham số       Kiểu dữ liệu           Tính bắt buộc   Mô tả
type          string                 không           Loại trạng thái của VPS:
- “dang-su-dung”: Đang sử dụng
- “het-han”: VPS đã hết hạn
- “all”: Tất cả
qtt           int                    không           Số lượng VPS: mặc định 30 VPS (Không
được quá 300 VPS)
page          int                    không           Số trang cần lấy: mặc định 0
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"list-service": {} dữ liệu danh sách vps vn
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

### 2. Hành động với VPS VN

**Mô tả:**
- Gửi yêu cầu đến hệ thống để thực hiện với các VPS VN đang hoạt động
- Các hành động đến VPS: bật, tắt, khởi động lại, hủy, kiểm tra hệ điều hành trước khi
cài đặt lại, cài đặt lại, bật - tắt auto gia hạn, nâng cấp, gia hạn,...
- Lưu ý: Đối với chức năng cài đặt lại VPS, Quý khách vui lòng kiểm tra hệ điều hành
trước khi cài đặt lại
- Lưu ý: Đối với VPS là sản phẩm đặc biệt sẽ không thực hiện được nâng cấp VPS.
- Lưu ý: Nếu số dư tài khoản không đủ, hệ thống sẽ trả về mã lỗi. Quý khách vui lòng
kiểm tra lại số dư tài khoản của mình trước khi thực hiện giao dịch.
b.    Hướng dẫn chức năng bật - tắt - khởi động lại - hủy - tắt/bật auto gia hạn VPS
- HTTP REQUEST
- **Endpoint:** `https://client.cloudnest.vn/api/agency/vps/action-vps`
- **Method:** `POST`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số                  Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type             application/json   có
api-username             string             có              Được cung cấp bởi Admin
api-app                  string             có              Được cung cấp bởi Admin
api-secret               string             có              Được cung cấp bởi Admin
auth-token               string             có              Được lấy từ “mục I”
```

**Cấu trúc Body**
```text
Tham số         Kiểu dữ liệu        Tính bắt buộc   Mô tả
action          string              có              Hành động với VPS:
“on”: Bật VPS
“off”: Tắt VPS
“restart”: Khởi động lại VPS
“cancel”: Hủy VPS
“on-auto-renew”: Bật auto gia hạn
“off-auto-renew”: Tắt auto gia hạn
vps-id          long                có              Được lấy từ “mục VI.1”
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"message": thông báo thành công,
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

c. Hướng dẫn chức năng cài đặt lại VPS

**Bước 1: Kiểm tra hệ điều hành của VPS được cài đặt lại**

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/vps/action-vps`
- **Method:** `POST`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số             Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type        application/json   có
api-username        string             có              Được cung cấp bởi Admin
api-app             string             có              Được cung cấp bởi Admin
api-secret          string             có              Được cung cấp bởi Admin
auth-token          string             có              Được lấy từ “mục I”
```

**Cấu trúc Body**
```text
Tham số       Kiểu dữ liệu       Tính bắt buộc   Mô tả
action        string             có              “action”: “check-os-when-rebuild-vps”
vps-id        long               có              Được lấy từ “mục VI.1”
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"message": thông báo thành công,
"list-os": [] danh sách hệ điều hành được phép cài đặt lại cho VPS này
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
●    Bước 2: Gửi yêu cầu cài đặt lại VPS
-    HTTP REQUEST
https://client.cloudnest.vn/api/agency/vps/action-vps
Method: POST
Host: client.cloudnest.vn
Content-Type: application/json
-       Tham số Header
Tham số                Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type           application/json   có
api-username           string             có              Được cung cấp bởi Admin
api-app                string             có              Được cung cấp bởi Admin
api-secret             string             có              Được cung cấp bởi Admin
auth-token             string             có              Được lấy từ “mục I”
-       Cấu trúc Body
Tham số       Kiểu dữ liệu   Tính bắt buộc    Mô tả
action        string         có               “action”: “confirm-rebuild-vps”
vps-id        long           có               Được lấy từ “mục VI.1”
os-id         int            có               Được lấy từ bước 1:
-    Example response
```

**Phản hồi thành công:**
```json
{
"error": 0,
"message": thông báo thành công,
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

d. Hướng dẫn chức năng nâng cấp VPS

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/vps/action-vps`
- **Method:** `POST`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số               Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type          application/json   có
api-username          string             có              Được cung cấp bởi Admin
api-app               string             có              Được cung cấp bởi Admin
api-secret            string             có              Được cung cấp bởi Admin
auth-token            string             có              Được lấy từ “mục I”
```

**Cấu trúc Body**
```text
Tham số        Kiểu dữ          Tính bắt buộc   Mô tả
liệu
action         string           có              “action”: “addon-vps”
vps-id         long             có              Được lấy từ “mục VI.1”
addon-cpu      int              có              Số lượng CPU muốn nâng cấp
addon-ram      int              có              Số lượng RAM muốn nâng cấp
addon-disk     int              có              Số lượng DISK muốn nâng cấp (Phải là số
chia hết cho 10)
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"message": thông báo thành công,
"credit": Số dư sau thanh toán,
"total": Tổng tiền đơn hàng,
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

e. Hướng dẫn chức năng gia hạn VPS

**HTTP request**
- **Endpoint:** `https://client.cloudnest.vn/api/agency/vps/action-vps`
- **Method:** `POST`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số             Kiểu dữ liệu        Tính bắt buộc    Mô tả
content-Type        application/json    có
api-username        string              có               Được cung cấp bởi Admin
api-app             string              có               Được cung cấp bởi Admin
api-secret          string              có               Được cung cấp bởi Admin
auth-token          string              có               Được lấy từ “mục I”
```

**Cấu trúc Body**
```text
Tham số             Kiểu dữ liệu       Tính bắt buộc    Mô tả
action              string             có               “action”: “renew-vps”
vps-id              long               có               Được lấy từ “mục VI.1”
billing-cycle       string             có               Được lấy từ Danh sách thời gian
thuê và từ sản phẩm của VPS
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"message": thông báo thành công,
"credit": Số dư sau thanh toán,
"total": Tổng tiền đơn hàng,
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

### 3. Lấy thông tin chi tiết VPS

**Mô tả:**
- Lấy thông tin chi tiết của VPS
- Có thể lấy thông tin chi tiết một hoặc nhiều VPS

**Hướng dẫn:**
- HTTP REQUEST
- **Endpoint:** `https://client.cloudnest.vn/api/agency/vps/get-info-vps`
- **Method:** `GET`
- **Host:** `client.cloudnest.vn`
- **Content-Type:** `application/json`

**Tham số Header**
```text
Tham số              Kiểu dữ liệu       Tính bắt buộc   Mô tả
content-Type         application/json   có
api-username         string             có              Được cung cấp bởi Admin
api-app              string             có              Được cung cấp bởi Admin
api-secret           string             có              Được cung cấp bởi Admin
auth-token           string             có              Được lấy từ “mục I”
```

**Cấu trúc Body**
```text
Tham số        Kiểu dữ liệu     Tính bắt buộc   Mô tả
vps-id         long or array    có              Có thể nhập một hoặc nhiều id
- Một VPS: "vps-id": 1
- Nhiều VPS: "vps-id": [1, 2], ID
được đưa vào 1 array
```

**Ví dụ phản hồi**

**Phản hồi thành công:**
```json
{
"error": 0,
"message": thông báo thành công,
"data": [] danh sách chi tiết VPS
}
```

**Phản hồi thất bại:**
```json
{
"error": 1,
"message": Nội dung lỗi
}
```

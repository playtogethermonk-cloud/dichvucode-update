Lấy thông tin tài khoản
GET
https://tainguyentesla.com/api/profile.php?api_key=9a499afe73527ecb9c83889418fad21bU0nzBvPfOw67KLAh95EFmY3ojIqx1a2t
Lấy danh sách chuyên mục và sản phẩm
GET
https://tainguyentesla.com/api/products.php?api_key=9a499afe73527ecb9c83889418fad21bU0nzBvPfOw67KLAh95EFmY3ojIqx1a2t
Lấy chi tiết sản phẩm
GET
https://tainguyentesla.com/api/product.php?api_key=9a499afe73527ecb9c83889418fad21bU0nzBvPfOw67KLAh95EFmY3ojIqx1a2t&product=3
Lấy chi tiết đơn hàng
GET
https://tainguyentesla.com/api/order.php?api_key=9a499afe73527ecb9c83889418fad21bU0nzBvPfOw67KLAh95EFmY3ojIqx1a2t&order=7NVD67d9a4bf5406b
Mua hàng
POST or GET
https://tainguyentesla.com/api/buy_product
form-data:

action: buyProduct
id: ID sản phẩm cần mua
amount: Số lượng cần mua
coupon: Mã giảm giá nếu có
api_key: 9a49********************************************************1a2t
Response:
{
    "status": "success",
    "msg": "Tạo đơn hàng thành công!",
    "trans_id": "JF465f728224ce11",
    "data": [
        "1000040304952|GUTJXYIFPWLHCNDOMBRKVAQESZ",
        "1000087676467|IVMRLABECWTQYUXHPOFNJDSZGK",
        "1000073612513|ERKPFTVCAJDLINWMXSUOGBQZHY",
        "1000011975745|JXEZTVLYOFBQNRHGDKMIPUCAWS"
    ]
}
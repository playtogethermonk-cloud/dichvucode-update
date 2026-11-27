/**
 * Catalog endpoint API agency — nguồn sự thật cho /document-api page.
 *
 * Mọi endpoint yêu cầu `api-username`, `api-app`, `api-secret` và `auth-token` (trừ /get-token).
 * Đối tác trừ tiền trực tiếp từ số dư của tài khoản sở hữu API credential.
 * Mọi giao dịch đều ghi vào log số dư + audit log API.
 */
export interface ApiParam {
  name: string
  type: "string" | "number" | "boolean" | "object" | "array"
  required?: boolean
  description?: string
  example?: string | number | boolean
}
export interface ApiEndpoint {
  /** Sluggified id, dùng làm anchor */
  id: string
  /** HTTP method */
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH"
  /** Path bắt đầu bằng /api/agency/... */
  path: string
  /** Tên hiển thị tiếng Việt */
  title: string
  /** Mô tả tiếng Việt */
  description?: string
  /** Scope yêu cầu (vd "websites:read"). null = chỉ cần auth */
  scope: string | null
  /** Có yêu cầu auth-token? Mặc định true. False chỉ cho /get-token */
  requiresIdempotency?: boolean
  requiresAuth?: boolean
  /** Path params */
  pathParams?: ApiParam[]
  /** Query params */
  queryParams?: ApiParam[]
  /** Body params */
  bodyParams?: ApiParam[]
  /** Mẫu body JSON */
  bodyExample?: unknown
  /** Mẫu response success */
  responseExample: unknown
}
export interface ApiSection {
  id: string
  title: string
  /** Optional intro */
  intro?: string
  endpoints: ApiEndpoint[]
}
const orderId = "65f1234567890abcdef12345"
export const API_DOCS_SECTIONS: ApiSection[] = [
  // ─── Auth ───────────────────────────────────────────────────────────────
  {
    id: "auth",
    title: "Xác thực",
intro: "Tất cả request phải gửi `api-username`, `api-app`, `api-secret`. Gọi `/get-token` để đổi thành JWT `auth-token` có hiệu lực 8 giờ; các request nghiệp vụ gửi đủ bốn header. API Key cũ không còn được chấp nhận.",
    endpoints: [
      {
        id: "get-token",
        method: "POST",
        path: "/api/agency/get-token",
        title: "Lấy auth-token",
description: "Đổi bộ api-username/api-app/api-secret sang JWT có thời hạn 8 giờ. Nếu token chưa hết hạn, trả lại token đang dùng. Giới hạn 10 request/phút theo IP.",
        scope: null,
        requiresAuth: false,
        responseExample: {
          error: 0,
          data: {
            "auth-token": "eyJhbGciOiJIUzI1NiIs...",
            "expires-in": 28800,
            "expires-at": "2026-05-30T20:14:32.000Z",
            "api-username": "agency_acme",
            "api-app": "production",
          },
          meta: {
            requestId: "req_8f3e2a1b...",
            timestamp: "2026-05-30T12:14:32.000Z",
          },
        },
      },
    ],
  },
  // ─── Account ────────────────────────────────────────────────────────────
  {
    id: "account",
    title: "Tài khoản",
    endpoints: [
      {
        id: "account-me",
        method: "GET",
        path: "/api/agency/account/me",
        title: "Thông tin tài khoản",
        description: "Trả thông tin cơ bản của đối tác: id, email, username, ngày tạo và quyền admin nếu có.",
        scope: "account:read",
        responseExample: {
          error: 0,
          data: {
            id: "65a1b2c3d4e5f6a7b8c9d0e1",
            username: "agency_acme",
            email: "agency@acme.com",
            balance: 5000000,
            admin: false,
            createdAt: "2025-01-15T10:00:00.000Z",
          },
        },
      },
      {
        id: "account-balance",
        method: "GET",
        path: "/api/agency/account/balance",
        title: "Số dư & lịch sử biến động",
        description: "Trả số dư hiện tại của tài khoản. Mọi giao dịch mua hàng qua API đều trừ trực tiếp vào số dư này. Kèm theo các giao dịch gần nhất.",
        scope: "account:read",
        queryParams: [
          { name: "limit", type: "number", description: "Số giao dịch trả về (1-100, mặc định 20)" },
        ],
        responseExample: {
          error: 0,
          data: {
            balance: 5000000,
            currency: "VND",
            recent: [
              {
                before: 5100000,
                change: -100000,
                after: 5000000,
                content: "Mua mã nguồn: SourceCode WP",
                at: "2026-05-29T08:30:12.000Z",
              },
            ],
          },
        },
      },
    ],
  },
  // ─── Websites ───────────────────────────────────────────────────────────
  {
    id: "websites",
    title: "Website",
    intro: "Marketplace mẫu website thuê theo tháng. Đối tác có 4 thao tác: liệt kê catalog, xem chi tiết, đặt thuê và tra lịch sử đơn của mình.",
    endpoints: [
      {
        id: "websites-list",
        method: "GET",
        path: "/api/agency/websites",
        title: "Danh sách mẫu website",
        description: "Trả danh sách các mẫu website đang mở bán. Hỗ trợ phân trang, tìm kiếm theo tên và lọc theo danh mục.",
        scope: "websites:read",
        queryParams: [
          { name: "page", type: "number", description: "Trang hiện tại (mặc định 1)" },
          { name: "limit", type: "number", description: "Số bản ghi/trang (1-50, mặc định 20)" },
          { name: "search", type: "string", description: "Tìm theo tên mẫu" },
          { name: "categoryId", type: "string", description: "Lọc theo danh mục" },
        ],
        responseExample: {
          error: 0,
          data: {
            items: [
              {
                id: "65a1b2c3...",
                serviceName: "Mẫu Bán hàng Pro",
                slug: "shop-pro",
                image: "/upload/services/shop.jpg",
                description: "...",
                pricing: [{ durationMonths: 1, pricePerMonth: 100000 }],
              },
            ],
            pagination: { page: 1, limit: 20, total: 42, totalPages: 3 },
          },
        },
      },
      {
        id: "websites-detail",
        method: "GET",
        path: "/api/agency/websites/{slug}",
        title: "Chi tiết mẫu website",
        scope: "websites:read",
        description: "Trả thông tin đầy đủ của một mẫu, kèm bảng giá thuê và gia hạn theo từng kỳ hạn.",
        pathParams: [{ name: "slug", type: "string", required: true, description: "Slug mẫu" }],
        responseExample: {
          error: 0,
          data: {
            id: "65a1b2c3...",
            serviceName: "Mẫu Bán hàng Pro",
            slug: "shop-pro",
            description: "...",
            featuresList: ["Trang chủ", "Sản phẩm", "Giỏ hàng"],
            pricing: [
              { durationMonths: 1, pricePerMonth: 100000, priceExtendPerMonth: 80000 },
              { durationMonths: 12, pricePerMonth: 80000, priceExtendPerMonth: 60000 },
            ],
          },
        },
      },
      {
        id: "websites-buy",
        method: "POST",
        path: "/api/agency/websites/buy",
        title: "Đặt thuê website",
description: "Tạo đơn thuê mới và trừ tiền trực tiếp vào số dư của đối tác. Khi mẫu hỗ trợ tự động và `domainNew=true`, hệ thống sẽ tự đăng ký domain, tạo zone Cloudflare và deploy mã nguồn — đối tác có thể theo dõi tiến độ qua endpoint chi tiết đơn.",
        scope: "websites:write",
        bodyParams: [
          { name: "serviceId", type: "string", required: true, description: "ID mẫu website" },
          { name: "durationMonths", type: "number", required: true, description: "Số tháng thuê (1-36)" },
          { name: "domainName", type: "string", required: true, description: "Domain khách hàng dùng" },
          { name: "domainNew", type: "boolean", description: "true = mua domain tự động cùng đơn" },
          { name: "domainTldId", type: "string", description: "Bắt buộc nếu `domainNew=true`" },
          { name: "shopAccount", type: "string", description: "Tài khoản admin shop (nếu cần)" },
          { name: "shopPassword", type: "string", description: "Mật khẩu admin shop" },
          { name: "couponCode", type: "string", description: "Mã giảm giá (nếu có)" },
        ],
        bodyExample: {
          serviceId: "65a1b2c3d4e5f6a7b8c9d0e1",
          durationMonths: 12,
          domainName: "myshop.com",
          domainNew: false,
          shopAccount: "admin",
          shopPassword: "secret123",
        },
        responseExample: {
          error: 0,
          message: "Đặt thuê website thành công",
          data: {
            orderId,
            serviceName: "Mẫu Bán hàng Pro",
            domainName: "myshop.com",
            domainTldName: null,
            couponCode: null,
            total: 960000,
          },
        },
      },
      {
        id: "websites-orders",
        method: "GET",
        path: "/api/agency/websites/orders",
        title: "Lịch sử đơn website",
        description: "Trả các đơn website đã đặt qua API credential này cùng trạng thái triển khai; không trả password dạng plaintext.",
        scope: "websites:read",
        queryParams: [
          { name: "page", type: "number", description: "Trang hiện tại (mặc định 1)" },
          { name: "limit", type: "number", description: "Số bản ghi/trang (1-100, mặc định 20)" },
          { name: "status", type: "string", description: "Lọc theo trạng thái: ns_pending, active, expired..." },
        ],
        responseExample: {
          error: 0,
          data: {
            items: [
              {
                id: orderId,
                serviceName: "Mẫu Bán hàng Pro",
                domainName: "myshop.com",
                status: "ns_pending",
                provisioning: {
                  nameServers: ["ns1.cloudflare.com", "ns2.cloudflare.com"],
                  zoneId: "abc123",
                },
              },
            ],
            pagination: { page: 1, limit: 20, total: 5, totalPages: 1 },
          },
        },
      },
      {
        id: "websites-order-detail",
        method: "GET",
        path: "/api/agency/websites/orders/{id}",
        title: "Chi tiết đơn website",
        scope: "websites:read",
        description: "Trả thông tin đầy đủ của một đơn: thông tin đăng nhập admin, các bước triển khai và trạng thái phân giải DNS.",
        pathParams: [{ name: "id", type: "string", required: true, description: "Order ID" }],
        responseExample: {
          error: 0,
          data: {
            id: orderId,
            domainName: "myshop.com",
            status: "ns_pending",
            shopAccount: "admin",
            shopPassword: "secret123",
            provisioning: {
              nameServers: ["ns1.cloudflare.com", "ns2.cloudflare.com"],
              stepLog: [
                { step: "cloudflare_zone", status: "ok", at: "..." },
                { step: "ns_propagation", status: "pending", at: "..." },
              ],
            },
          },
        },
      },
      {
        id: "websites-check-ns",
        method: "POST",
        path: "/api/agency/websites/orders/{id}/check-ns",
        title: "Kích hoạt deploy sau khi trỏ NS",
description: "Sau khi khách hàng đã trỏ name server, gọi endpoint này để hệ thống xác minh và tự động deploy mã nguồn. Có thể gọi nhiều lần — endpoint idempotent.",
        scope: "websites:write",
        pathParams: [{ name: "id", type: "string", required: true, description: "Order ID" }],
        responseExample: {
          error: 0,
          data: {
            status: "deploying",
            domain: "myshop.com",
            nameServers: ["ns1.cloudflare.com", "ns2.cloudflare.com"],
            message: "Hệ thống đã ghi nhận NS hợp lệ và bắt đầu deploy",
          },
        },
      },
    ],
  },
  // ─── Domains ────────────────────────────────────────────────────────────
  {
    id: "domains",
    title: "Tên miền",
    intro: "Đăng ký tên miền tự động và theo dõi tiến độ phân giải.",
    endpoints: [
      {
        id: "domains-tlds",
        method: "GET",
        path: "/api/agency/domains/tlds",
        title: "Bảng giá TLD",
        scope: "domains:read",
        description: "Trả danh sách các đuôi tên miền đang mở bán, kèm giá đăng ký và giá gia hạn áp dụng cho đối tác.",
        responseExample: {
          error: 0,
          data: {
            items: [{ id: "...", tld: "com", priceSold: 250000, renewSold: 280000 }],
            pagination: { page: 1, limit: 50, total: 30, totalPages: 1 },
          },
        },
      },
      {
        id: "domains-buy",
        method: "POST",
        path: "/api/agency/domains/buy",
        title: "Đăng ký tên miền",
        scope: "domains:write",
description: "Đăng ký tên miền mới cho đối tác. Khi TLD ở chế độ tự động, response có `status=processing` và hệ thống đăng ký ngầm — đối tác poll endpoint chi tiết đơn để biết khi nào hoàn tất.",
        bodyParams: [
          { name: "domain", type: "string", required: true, example: "myshop.com", description: "Tên miền đầy đủ" },
          { name: "tldId", type: "string", required: true, description: "ID TLD lấy từ bảng giá" },
          { name: "couponCode", type: "string", description: "Mã giảm giá (nếu có)" },
        ],
        bodyExample: { domain: "myshop.com", tldId: "65a1b2c3..." },
        responseExample: {
          error: 0,
          message: "Đã khởi tạo đăng ký tên miền",
          data: {
            orderId,
            domainName: "myshop.com",
            totalAmount: 250000,
            provider: "spaceship",
            status: "processing",
          },
        },
      },
      {
        id: "domains-orders",
        method: "GET",
        path: "/api/agency/domains/orders",
        title: "Lịch sử đơn tên miền",
        scope: "domains:read",
        description: "Trả danh sách các tên miền đã đăng ký qua API credential này, kèm trạng thái và ngày hết hạn.",
        responseExample: {
          error: 0,
          data: {
            items: [
              {
                id: orderId,
                domainName: "myshop.com",
                status: "completed",
                providerStatus: "completed",
                expiredAt: "2027-05-30T...",
              },
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        },
      },
      {
        id: "domains-order-detail",
        method: "GET",
        path: "/api/agency/domains/orders/{id}",
        title: "Chi tiết đơn tên miền",
        scope: "domains:read",
        description: "Trả thông tin đầy đủ của một đơn tên miền, bao gồm name servers hiện tại và mã giao dịch nội bộ.",
        pathParams: [{ name: "id", type: "string", required: true }],
        responseExample: {
          error: 0,
          data: {
            id: orderId,
            domainName: "myshop.com",
            status: "completed",
            nameservers: ["ns1.cloudflare.com", "ns2.cloudflare.com"],
            spaceshipOperationId: "op_xxx",
          },
        },
      },
    ],
  },
  // ─── Cronjobs ──────────────────────────────────────────────────────────
  {
    id: "cronjobs",
    title: "Cronjob",
    intro: "Tạo lịch ping URL theo chu kỳ định kỳ trên server giám sát của hệ thống.",
    endpoints: [
      {
        id: "cronjobs-buy",
        method: "POST",
        path: "/api/agency/cronjobs/buy",
        title: "Tạo cronjob",
        scope: "cronjobs:write",
description: "Tạo cronjob mới và thuê slot trong số tháng chỉ định. Tiền được trừ trực tiếp vào số dư đối tác. Hệ thống chỉ hỗ trợ GET và POST, chu kỳ tối thiểu 30 giây.",
        bodyParams: [
          { name: "serverId", type: "string", required: true, description: "ID server giám sát" },
          { name: "url", type: "string", required: true, description: "URL cần gọi định kỳ" },
          { name: "method", type: "string", description: "GET hoặc POST (mặc định GET)" },
          { name: "intervalSeconds", type: "number", required: true, description: "Chu kỳ chạy (30-31536000 giây)" },
          { name: "month", type: "number", required: true, description: "Số tháng thuê (1-24)" },
          { name: "headers", type: "string", description: "Headers dạng JSON encoded («8KB)" },
          { name: "body", type: "string", description: "Body request («16KB) — chỉ dùng với POST" },
        ],
        bodyExample: {
          serverId: "65a1b2c3...",
          url: "https://api.example.com/cron",
          method: "POST",
          intervalSeconds: 300,
          month: 1,
        },
        responseExample: {
          error: 0,
          message: "Tạo cronjob thành công",
          data: { jobId: "...", url: "https://api.example.com/cron", payment: 50000 },
        },
      },
      {
        id: "cronjobs-list",
        method: "GET",
        path: "/api/agency/cronjobs",
        title: "Danh sách cronjob",
        scope: "cronjobs:read",
        description: "Trả danh sách các cronjob đối tác đã tạo qua API.",
        responseExample: {
          error: 0,
          data: {
            items: [{ id: "...", url: "...", intervalSeconds: 300, status: "active" }],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        },
      },
      {
        id: "cronjobs-detail",
        method: "GET",
        path: "/api/agency/cronjobs/{id}",
        title: "Chi tiết cronjob",
        scope: "cronjobs:read",
        pathParams: [{ name: "id", type: "string", required: true }],
        description: "Trả thông tin chi tiết của một cronjob, kèm thời điểm chạy gần nhất và mã trạng thái HTTP gần nhất.",
        responseExample: {
          error: 0,
          data: { id: "...", url: "...", lastRun: "...", lastStatus: 200 },
        },
      },
    ],
  },
  // ─── Logos ──────────────────────────────────────────────────────────────
  {
    id: "logos",
    title: "Logo",
    intro: "Đặt logo theo gói có sẵn — designer hệ thống thiết kế và bàn giao file.",
    endpoints: [
      {
        id: "logos-list",
        method: "GET",
        path: "/api/agency/logos",
        title: "Danh sách gói logo",
        scope: "logos:read",
        description: "Trả danh sách các gói logo đang mở bán, có thể lọc theo danh mục.",
        responseExample: {
          error: 0,
          data: {
            items: [{ id: "...", title: "Logo Pro", price: 500000 }],
            pagination: { page: 1, limit: 20, total: 5, totalPages: 1 },
          },
        },
      },
      {
        id: "logos-detail",
        method: "GET",
        path: "/api/agency/logos/{slug}",
        title: "Chi tiết gói logo",
        scope: "logos:read",
        description: "Trả thông tin chi tiết của một gói logo, bao gồm mô tả và giá.",
        pathParams: [{ name: "slug", type: "string", required: true }],
        responseExample: {
          error: 0,
          data: { id: "...", title: "Logo Pro", description: "...", price: 500000 },
        },
      },
      {
        id: "logos-buy",
        method: "POST",
        path: "/api/agency/logos/buy",
        title: "Đặt logo",
        scope: "logos:write",
description: "Tạo đơn đặt logo cho khách hàng cuối của đối tác. Tiền được trừ vào số dư đối tác. Đơn ở trạng thái `pending` cho đến khi designer hoàn tất.",
        bodyParams: [
          { name: "logoId", type: "string", required: true, description: "ID gói logo" },
          { name: "shopName", type: "string", required: true, description: "Tên shop khách hàng cuối (2-200 ký tự)" },
          { name: "customNote", type: "string", description: "Ghi chú thiết kế tùy chỉnh («1000 ký tự)" },
        ],
        bodyExample: { logoId: "65a1b2c3...", shopName: "Shop ABC" },
        responseExample: {
          error: 0,
          message: "Đặt logo thành công",
          data: { orderId, logoTitle: "Logo Pro", shopName: "Shop ABC", price: 500000 },
        },
      },
      {
        id: "logos-orders",
        method: "GET",
        path: "/api/agency/logos/orders",
        title: "Lịch sử đơn logo",
        scope: "logos:read",
        description: "Trả danh sách đơn logo đã đặt qua API credential này. Đơn đã hoàn tất có kèm link tải file thiết kế.",
        responseExample: {
          error: 0,
          data: {
            items: [
              { id: orderId, title: "Logo Pro", status: "completed", fileUrl: "https://..." },
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        },
      },
      {
        id: "logos-order-detail",
        method: "GET",
        path: "/api/agency/logos/orders/{id}",
        title: "Chi tiết đơn logo",
        scope: "logos:read",
        description: "Trả thông tin chi tiết của một đơn logo, kèm link tải file khi đã hoàn tất.",
        pathParams: [{ name: "id", type: "string", required: true }],
        responseExample: {
          error: 0,
          data: { id: orderId, status: "completed", fileUrl: "https://..." },
        },
      },
    ],
  },
  // ─── Products (mã nguồn) ────────────────────────────────────────────────
  {
    id: "products",
    title: "Mã nguồn",
    intro: "Marketplace mã nguồn để đối tác bán lại cho khách hàng cuối. " +
      "Sau khi mua, link tải nằm trong endpoint chi tiết đơn — đối tác lưu lại để gửi cho khách.",
    endpoints: [
      {
        id: "products-list",
        method: "GET",
        path: "/api/agency/products",
        title: "Danh sách mã nguồn",
        scope: "products:read",
        description: "Trả danh sách các mã nguồn đang mở bán, hỗ trợ tìm kiếm và lọc danh mục.",
        queryParams: [
          { name: "page", type: "number", description: "Trang hiện tại (mặc định 1)" },
          { name: "limit", type: "number", description: "Số bản ghi/trang (1-50, mặc định 20)" },
          { name: "search", type: "string", description: "Tìm theo tên mã nguồn" },
          { name: "categoryId", type: "string", description: "Lọc theo danh mục" },
        ],
        responseExample: {
          error: 0,
          data: {
            items: [
              {
                id: "...",
                title: "Source WordPress Theme",
                slug: "wp-theme-pro",
                price: 1000000,
                salePrice: 800000,
              },
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        },
      },
      {
        id: "products-detail",
        method: "GET",
        path: "/api/agency/products/{slug}",
        title: "Chi tiết mã nguồn",
        scope: "products:read",
        description: "Trả thông tin đầy đủ của một mã nguồn cùng các sản phẩm liên quan để đối tác cross-sell.",
        pathParams: [{ name: "slug", type: "string", required: true }],
        responseExample: {
          error: 0,
          data: {
            id: "...",
            title: "Source WordPress Theme",
            description: "...",
            price: 1000000,
            related: [{ id: "...", title: "Source Y", slug: "source-y" }],
          },
        },
      },
      {
        id: "products-buy",
        method: "POST",
        path: "/api/agency/products/buy",
        title: "Mua mã nguồn",
        scope: "products:write",
        description: "Mua mã nguồn ngay lập tức. Tiền được trừ vào số dư đối tác và link tải có sẵn trong endpoint chi tiết đơn.",
        bodyParams: [
          { name: "productId", type: "string", required: true, description: "ID mã nguồn" },
          { name: "couponCode", type: "string", description: "Mã giảm giá (nếu có)" },
        ],
        bodyExample: { productId: "65a1b2c3..." },
        responseExample: {
          error: 0,
          message: "Mua mã nguồn thành công",
          data: { orderId, totalPrice: 800000, productTitle: "Source WP" },
        },
      },
      {
        id: "products-orders",
        method: "GET",
        path: "/api/agency/products/orders",
        title: "Lịch sử mua mã nguồn",
        scope: "products:read",
        description: "Trả danh sách các mã nguồn đã mua kèm link tải. Đối tác sử dụng `downloadUrl` để giao file cho khách hàng cuối.",
        responseExample: {
          error: 0,
          data: {
            items: [
              {
                id: orderId,
                productTitle: "Source WordPress Theme",
                productSlug: "wp-theme-pro",
                totalPrice: 800000,
                downloadUrl: "https://cdn.vanchungdev.example/files/wp-theme.zip",
                orderDate: "2026-05-29T...",
              },
            ],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        },
      },
      {
        id: "products-order-detail",
        method: "GET",
        path: "/api/agency/products/orders/{id}",
        title: "Chi tiết đơn mã nguồn",
        scope: "products:read",
        description: "Trả thông tin chi tiết một đơn mã nguồn, kèm link tải file.",
        pathParams: [{ name: "id", type: "string", required: true }],
        responseExample: {
          error: 0,
          data: {
            id: orderId,
            product: { title: "Source WP", slug: "wp-theme-pro" },
            downloadUrl: "https://cdn.vanchungdev.example/files/wp-theme.zip",
          },
        },
      },
    ],
  },
  // ─── Hosting ────────────────────────────────────────────────────────────
  {
    id: "hosting",
    title: "Hosting",
intro: "Danh mục, đặt mua và tra cứu đơn Hosting. Đơn được tạo qua service checkout hiện hữu, tính giá trên máy chủ, trừ ví và đưa vào hàng đợi provisioning. Header Idempotency-Key là bắt buộc khi tạo đơn.",
    endpoints: [
      {
        id: "hosting-products",
        method: "GET",
        path: "/api/agency/hosting/products",
        title: "Danh mục Hosting",
        scope: "hosting:read",
        description: "Lấy các gói Hosting đang mở bán cùng chu kỳ và giá đã cấu hình. Hỗ trợ page, limit, search.",
        queryParams: [
          { name: "page", type: "number", description: "Trang (mặc định 1)" },
          { name: "limit", type: "number", description: "Số gói/trang (1-100, mặc định 50)" },
          { name: "search", type: "string", description: "Tìm theo tên gói" },
        ],
        responseExample: {
          error: 0,
          data: {
            items: [{ id: "65a1b2c3...", packageId: "hosting-basic", name: "Hosting Basic", cycles: [{ months: 1, price: 99000, discountPercent: 0 }] }],
            pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
          },
        },
      },
      {
        id: "hosting-orders-create",
        method: "POST",
        requiresIdempotency: true,
        path: "/api/agency/hosting/orders",
        title: "Đặt mua Hosting",
        scope: "hosting:write",
description: "Tạo đơn Hosting và trừ ví theo giá gói/chu kỳ trên hệ thống. Gửi header Idempotency-Key duy nhất cho mỗi ý định mua; retry cùng key và cùng payload sẽ trả lại đơn hiện có. HTTP 201 khi tạo mới, 200 khi replay. Tài khoản phải có email hợp lệ.",
        bodyParams: [
          { name: "packageId", type: "string", required: true, description: "Package ID hoặc legacy package ID" },
          { name: "domain", type: "string", required: true, description: "Tên miền chính" },
          { name: "months", type: "number", required: true, description: "Chu kỳ tháng đã có cấu hình (1-120)" },
          { name: "coupon", type: "string", description: "Mã giảm giá" },
          { name: "username", type: "string", description: "Username cPanel tùy chọn; nếu bỏ trống sẽ tự sinh từ domain" },
          { name: "password", type: "string", description: "Mật khẩu cPanel tùy chọn (8-128 ký tự)" },
        ],
        bodyExample: { packageId: "hosting-basic", domain: "example.com", months: 12 },
        responseExample: {
          error: 0,
          message: "Đơn đã được thanh toán và đang được đưa vào hàng đợi khởi tạo dịch vụ.",
          data: {
            orderId, type: "hosting", status: "pending", amount: 990000, currency: "VND", idempotent: false,
            provisioning: { enabled: true, state: "queued" }
          },
        },
      },
      {
        id: "hosting-orders-list",
        method: "GET",
        path: "/api/agency/hosting/orders",
        title: "Danh sách đơn Hosting",
        scope: "hosting:read",
        description: "Chỉ trả các đơn thuộc tài khoản API credential hiện tại. Không trả mật khẩu hoặc dữ liệu credential đã mã hóa.",
        queryParams: [
          { name: "page", type: "number", description: "Trang (mặc định 1)" },
          { name: "limit", type: "number", description: "Số đơn/trang (1-100, mặc định 20)" },
          { name: "status", type: "string", description: "active, expired, suspended, pending, failed, deleted hoặc cancelled" },
        ],
        responseExample: {
          error: 0, data: {
            items: [{
              id: orderId, packageId: "hosting-basic", domain: "example.com", status: "pending",
              provisioningState: "queued", amount: 990000
            }], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 }
          }
        },
      },
      {
        id: "hosting-orders-detail",
        method: "GET",
        path: "/api/agency/hosting/orders/{id}",
        title: "Chi tiết đơn Hosting",
        scope: "hosting:read",
        description: "Tra cứu chi tiết một đơn thuộc tài khoản hiện tại. ID là Mongo ObjectId.",
        pathParams: [{ name: "id", type: "string", required: true, description: "ID đơn Hosting" }],
        responseExample: {
          error: 0, data: {
            id: orderId, domain: "example.com", username: "examplecp", status: "pending",
            provisioningState: "queued", startDate: null, endDate: null
          }
        },
      },
    ],
  },
  // ─── VPS ────────────────────────────────────────────────────────────────
  {
    id: "vps",
    title: "Cloud VPS",
intro: "Danh mục VPS lấy từ cấu hình VNHost. API tự xác định nhà cung cấp theo gói; không cho phép client chuyển gói sang nhà cung cấp khác. Khi kết quả provider không xác định do timeout/5xx, đơn được giữ tiền và chuyển đối soát để tránh cấp phát trùng.",
    endpoints: [
      {
        id: "vps-products",
        method: "GET",
        path: "/api/agency/vps/products",
        title: "Danh mục VPS",
        scope: "vps:read",
        description: "Lấy gói VPS đang được công bố, kèm providerProductId, cấu hình và giá theo chu kỳ.",
        queryParams: [
          { name: "page", type: "number", description: "Trang (mặc định 1)" },
          { name: "limit", type: "number", description: "Số gói/trang (1-100, mặc định 50)" },
          { name: "site", type: "string", description: "Lọc VNCLOUD, CLOUDNEST hoặc H2CLOUD" },
          { name: "search", type: "string", description: "Tìm theo tên gói" },
        ],
        responseExample: {
          error: 0, data: {
            items: [{
              id: "65a1b2c3...", packageId: "cloudnest-494", slug: "vps-basic",
              name: "VPS Basic", site: "CLOUDNEST", cpu: 1, ram: 2, disk: 30, pricing: {
                monthly: {
                  billingCycle: "monthly", label: "1 Tháng",
                  months: 1, amount: 99000
                }
              }
            }], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 }
          }
        },
      },
      {
        id: "vps-product-detail",
        method: "GET",
        path: "/api/agency/vps/products/{id}",
        title: "Chi tiết gói VPS",
        scope: "vps:read",
        description: "Tìm gói theo Mongo ID, legacy ID, slug hoặc provider product ID.",
        pathParams: [{ name: "id", type: "string", required: true, description: "Định danh gói VPS" }],
        responseExample: {
          error: 0, data: {
            id: "65a1b2c3...", packageId: "cloudnest-494", site: "CLOUDNEST", cpu: 1, ram: 2, disk: 30,
            monthlyPrice: 99000
          }
        },
      },
      {
        id: "vps-os",
        method: "GET",
        path: "/api/agency/vps/os",
        title: "Danh sách hệ điều hành VPS",
        scope: "vps:read",
        description: "Lấy các hệ điều hành đang được công bố trong catalogue VNHost.",
        responseExample: { error: 0, data: { items: [{ id: "7", name: "Linux Ubuntu-22.04", family: "ubuntu" }] } },
      },
      {
        id: "vps-orders-create",
        method: "POST",
        requiresIdempotency: true,
        path: "/api/agency/vps/orders",
        title: "Đặt mua VPS",
        scope: "vps:write",
description: "Tạo đơn VPS, tính giá và trừ ví theo cấu hình từ database. Gửi header Idempotency-Key duy nhất cho mỗi ý định mua; retry cùng key/payload sẽ trả lại đơn hiện có. cpu/ram/disk là cấu hình tổng mong muốn, không phải số addon. HTTP 201 khi tạo mới, 200 khi replay.",
        bodyParams: [
          { name: "packageId", type: "string", required: true, description: "Mongo ID, legacy ID, slug hoặc provider product ID" },
          {
            name: "billingCycle", type: "string", required: true,
            description: "monthly, twomonthly, quarterly, semiannually, annually, biennially hoặc triennially"
          },
          { name: "os", type: "string", required: true, description: "OS ID trong danh mục /vps/os" },
          { name: "cpu", type: "number", required: true, description: "Tổng số vCPU yêu cầu" },
          { name: "ram", type: "number", required: true, description: "Tổng RAM theo đơn vị GB" },
          { name: "disk", type: "number", required: true, description: "Tổng dung lượng disk theo GB" },
          { name: "quantity", type: "number", description: "Số VPS (1-50, mặc định 1)" },
          { name: "coupon", type: "string", description: "Mã giảm giá" },
        ],
        bodyExample: { packageId: "cloudnest-494", billingCycle: "monthly", os: "7", cpu: 1, ram: 2, disk: 30, quantity: 1 },
        responseExample: {
          error: 0, data: {
            orderId, type: "vps", status: "pending", amount: 99000, currency: "VND", idempotent: false,
            provisioning: { enabled: true, state: "queued" }
          }
        },
      },
      {
        id: "vps-orders-list",
        method: "GET",
        path: "/api/agency/vps/orders",
        title: "Danh sách đơn VPS",
        scope: "vps:read",
        description: "Chỉ trả đơn thuộc tài khoản sở hữu API credential. Không trả mật khẩu root trong danh sách.",
        queryParams: [
          { name: "page", type: "number", description: "Trang (mặc định 1)" },
          { name: "limit", type: "number", description: "Số đơn/trang (1-100, mặc định 20)" },
          { name: "status", type: "string", description: "active, pending, cancel, cancelled, expired, suspended hoặc failed" },
          { name: "site", type: "string", description: "VNCLOUD, CLOUDNEST hoặc H2CLOUD" },
        ],
        responseExample: {
          error: 0, data: {
            items: [{
              id: orderId, packageId: "cloudnest-494", remoteId: "VPS-123", site: "CLOUDNEST",
              ip: "203.0.113.10", status: "active", amount: 99000
            }], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 }
          }
        },
      },
      {
        id: "vps-orders-detail",
        method: "GET",
        path: "/api/agency/vps/orders/{id}",
        title: "Chi tiết đơn VPS",
        scope: "vps:read",
        description: "Tra cứu chi tiết một VPS thuộc tài khoản hiện tại. ID là Mongo ObjectId; không trả mật khẩu root.",
        pathParams: [{ name: "id", type: "string", required: true, description: "ID đơn VPS" }],
        responseExample: {
          error: 0, data: {
            id: orderId, packageId: "cloudnest-494", remoteId: "VPS-123", site: "CLOUDNEST",
            ip: "203.0.113.10", status: "active", provisioningState: "active"
          }
        },
      },
    ],
  },
  {
    id: "service-actions",
    title: "Gia hạn & hủy dịch vụ",
intro: "Mỗi thao tác thay đổi dịch vụ cần Idempotency-Key riêng. Gửi lại cùng key và cùng payload sẽ trả kết quả cũ; dùng key đó với payload khác sẽ nhận HTTP 409. Hủy Hosting chỉ hoàn tất sau khi WHM xác nhận; hủy VPS chỉ hoàn tất sau khi nhà cung cấp xác nhận.",
    endpoints: [
      {
        id: "hosting-renew",
        method: "POST",
        path: "/api/agency/hosting/orders/{id}/renew",
        title: "Gia hạn Hosting",
        scope: "hosting:write",
        requiresIdempotency: true,
        pathParams: [{ name: "id", type: "string", required: true, description: "ID đơn Hosting" }],
        bodyParams: [{ name: "months", type: "number", required: true, description: "Số tháng gia hạn (1–120)" }, {
          name: "coupon",
          type: "string", description: "Mã giảm giá nếu có"
        }],
        bodyExample: { months: 12 },
        responseExample: { error: 0, data: { success: true, operationId: "65f1234567890abcdef12345", message: "Gia hạn Hosting thành công" } },
      },
      {
        id: "hosting-cancel",
        method: "POST",
        path: "/api/agency/hosting/orders/{id}/cancel",
        title: "Hủy Hosting",
        scope: "hosting:write",
        requiresIdempotency: true,
        pathParams: [{ name: "id", type: "string", required: true, description: "ID đơn Hosting" }],
        bodyParams: [{ name: "confirm", type: "boolean", required: true, description: "Phải là true để xác nhận hủy" }],
        bodyExample: { confirm: true },
        responseExample: { error: 0, data: { success: true, status: "cancelled", message: "Nhà cung cấp đã xác nhận hủy Hosting" } },
      },
      {
        id: "vps-renew",
        method: "POST",
        path: "/api/agency/vps/orders/{id}/renew",
        title: "Gia hạn VPS",
        scope: "vps:write",
        requiresIdempotency: true,
        pathParams: [{ name: "id", type: "string", required: true, description: "ID đơn VPS" }],
        bodyParams: [{
          name: "billingCycle", type: "string", required: true,
          description: "Chu kỳ gia hạn hợp lệ theo gói và nhà cung cấp"
        }, { name: "coupon", type: "string", description: "Mã giảm giá nếu có" }],
        bodyExample: { billingCycle: "monthly" },
        responseExample: { error: 0, data: { success: true, amount: 99000, cycle: "monthly", expiresAt: "2027-11-14" } },
      },
      {
        id: "vps-cancel",
        method: "POST",
        path: "/api/agency/vps/orders/{id}/cancel",
        title: "Hủy VPS",
        scope: "vps:write",
        requiresIdempotency: true,
        pathParams: [{ name: "id", type: "string", required: true, description: "ID đơn VPS" }],
        bodyParams: [{ name: "confirm", type: "boolean", required: true, description: "Phải là true để xác nhận hủy" }],
        bodyExample: { confirm: true },
        responseExample: { error: 0, data: { success: true, message: "Hủy VPS thành công" } },
      },
    ],
  },
  {
    id: "webhooks",
    title: "Webhook subscriptions & delivery",
intro: "Webhook chỉ nhận HTTPS cổng 443 và hostname có DNS công khai; địa chỉ private, loopback và redirect không được phép. Chữ ký HMAC-SHA256 có dạng `t={timestamp},v1={signature}` trên chuỗi `{timestamp}.{rawBody}`; dùng secret nhận một lần khi tạo subscription để xác minh.",
    endpoints: [
      {
        id: "webhooks-list",
        method: "GET",
        path: "/api/agency/webhooks",
        title: "Danh sách webhook",
        scope: "webhooks:read",
        responseExample: {
          error: 0, data: {
            items: [{
              id: "65a1b2c3...", url: "https://partner.example/webhooks/vnhost",
              events: ["vps.renewed", "hosting.cancelled"], status: "active"
            }], availableEvents: ["hosting.order.created", "hosting.created",
              "hosting.renewed", "hosting.cancelled", "vps.order.created", "vps.created", "vps.renewed", "vps.cancelled", "webhook.test"]
          }
        },
      },
      {
        id: "webhooks-create",
        method: "POST",
        path: "/api/agency/webhooks",
        title: "Đăng ký webhook",
        scope: "webhooks:write",
        bodyParams: [{ name: "url", type: "string", required: true, description: "URL HTTPS, cổng 443" }, {
          name: "events",
          type: "array", required: true, description: "Danh sách event đăng ký; có thể dùng wildcard `*`"
        }],
        bodyExample: { url: "https://partner.example/webhooks/vnhost", events: ["vps.renewed", "hosting.cancelled"] },
        responseExample: {
          error: 0, data: {
            id: "65a1b2c3...", url: "https://partner.example/webhooks/vnhost", events: ["vps.renewed"],
            secret: "whsec_shown_once"
          }
        },
      },
      {
        id: "webhooks-update",
        method: "PATCH",
        path: "/api/agency/webhooks/{id}",
        title: "Cập nhật webhook",
        scope: "webhooks:write",
        pathParams: [{ name: "id", type: "string", required: true, description: "Webhook ID" }],
        bodyExample: { events: ["vps.renewed"], status: "active" },
        responseExample: { error: 0, data: { id: "65a1b2c3...", status: "active" } },
      },
      {
        id: "webhooks-delete",
        method: "DELETE",
        path: "/api/agency/webhooks/{id}",
        title: "Thu hồi webhook",
        scope: "webhooks:write",
        pathParams: [{ name: "id", type: "string", required: true, description: "Webhook ID" }],
        responseExample: { error: 0, data: { id: "65a1b2c3...", revoked: true } },
      },
      {
        id: "webhooks-test",
        method: "POST",
        path: "/api/agency/webhooks/{id}/test",
        title: "Gửi webhook kiểm thử",
        scope: "webhooks:write",
        pathParams: [{ name: "id", type: "string", required: true, description: "Webhook ID" }],
        responseExample: { error: 0, data: { eventId: "evt_test_...", deliveryId: "65a1b2c3..." } },
      },
      {
        id: "webhooks-deliveries",
        method: "GET",
        path: "/api/agency/webhooks/{id}/deliveries",
        title: "Lịch sử gửi webhook",
        scope: "webhooks:read",
        pathParams: [{ name: "id", type: "string", required: true, description: "Webhook ID" }],
        queryParams: [{ name: "limit", type: "number", description: "Số delivery (1–100, mặc định 50)" }],
        responseExample: { error: 0, data: { items: [{ id: "65a1b2c3...", eventType: "vps.renewed", status: "delivered", attempts: 1, httpStatus: 200 }] } },
      },
    ],
  },
]
/** Flatten all endpoints kèm sectionId — dùng cho search Cmd+K */
export interface FlatEndpoint extends ApiEndpoint {
  sectionId: string
  sectionTitle: string
}
export function getAllEndpoints(): FlatEndpoint[] {
  const flat: FlatEndpoint[] = []
  for (const section of API_DOCS_SECTIONS) {
    for (const ep of section.endpoints) {
      flat.push({ ...ep, sectionId: section.id, sectionTitle: section.title })
    }
  }
  return flat
}

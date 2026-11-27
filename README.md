## P45.9 — Kết quả NCC ghi nguyên tử (24/11/2026)

Đã bổ sung transaction đồng bộ kết quả NCC và trạng thái đơn để ngăn việc outbox/đơn bị lệch khi có lỗi hoặc hai admin xử lý đồng thời. Các kiểm thử offline đã chạy; cần import ZIP này lên GitHub và chạy full CI cùng MongoDB rs0 trước khi nghiệm thu production. Xem `SMM_P45_STAGE9_RELEASE_NOTES.md` và `docs/SMM_P45_STAGE9_ATOMIC_SUPPLIER_OUTCOME.md`.

> Các mục mô tả việc để `SMM_MODE=disabled` bên dưới là **ghi chú lịch sử của gói P43**, không phải cấu hình P45.9. `.env` P45.9 chứa mẫu live nhưng **thiếu secret thật**, nên không được triển khai nhận tiền thật khi chưa nghiệm thu.

## P45.8 — Gửi NCC nguyên tử và kiểm toán dependencies (24/11/2026)

Mã nguồn P45.8 bổ sung transaction cho hai trạng thái `CLAIMED`/`SUBMITTING`, kiểm tra chứng cứ giữ tiền trước khi commit, mở rộng MongoDB CI cho CAPTURE và rollback. Có báo cáo audit GitHub Actions và bản nâng cấp thư viện ứng viên đang được kiểm tra. **Build P45 và giao dịch NCC thật chưa nghiệm thu**; xem `SMM_P45_STAGE8_RELEASE_NOTES.md` và `docs/SMM_P45_STAGE8_CLAIM_TRANSACTION_AND_SECURITY.md`.

> **P45.7 (2026-11-24):** API reseller có hạn mức tổng VND/ngày UTC ghi cùng transaction đặt đơn, bắt buộc unique index NCC; có bài kiểm thử MongoDB rs0 tranh chấp tiền SMM/VNHOST. Xem `SMM_P45_STAGE7_RELEASE_NOTES.md`. Chưa có production sign-off.

> **P45.6:** API đại lý SMMv2 với `quote/add`, khóa `orders.write` riêng và giới hạn IP/giá. Đọc `SMM_P45_STAGE6_RELEASE_NOTES.md` và `docs/SMM_P45_V2_LIVE_API.md`. Chưa nghiệm thu production.

# P45 live checkout + terminal refund (chưa nghiệm thu production)

Bước 1 bổ sung luồng đặt đơn Default thật: tRPC `smmLive.placeOrder`, MongoDB transaction giữ tiền, journal + outbox, worker POST lệnh `add` NCC thật một lần, quyết toán CAPTURE khi có upstream order ID. Cần migration `npm run smm:live:prepare-indexes`, cron riêng và secrets thật trước khi sử dụng.

Gói ZIP chứa **`.env` mới** không có thông tin bí mật thực, được `.gitignore` loại trừ khỏi GitHub. P45.3 có mã xử lý UNKNOWN hai admin, P45.4 bổ sung hoàn tiền sau CAPTURE có hai admin và LogBalance trong transaction. Chưa nghiệm thu NCC production, rollback/việc hoàn tiền live hay tất cả 29 chức năng; không bỏ qua các điều kiện tài chính. Xem `SMM_P45_STAGE4_RELEASE_NOTES.md` và `docs/SMM_P45_LIVE_ROLLOUT.md`.

# VNHOST V4.5.4 + SMMPANEL2 — source P43 (SAFE, NOT PRODUCTION APPROVED)

> Gói mã nguồn này có các tính năng SMM đang triển khai, **không** phải phiên bản đã nghiệm thu vận hành thật. Giữ `SMM_MODE=disabled`, `SMM_CHECKOUT_ENABLED=false` và mọi cờ giao dịch nhà cung cấp ở trạng thái false. Xem `SMM_P43_RELEASE_NOTES.md` và `docs/SMM_P42_STATUS_29.md`.

Để kiểm tra trước khi đẩy lên GitHub: `npm run repo:preflight`. Để test offline: `npm run test:smm:offline && npm run test:marketplace`. Để build thật cần `npm ci --include=dev && npm run typecheck && npm run build` trên máy có mạng/CI, không đưa secrets vào repository.

> **VNHost Marketplace V4.5 (bản mã nguồn offline, chưa nghiệm thu production):** Chỉ hỗ trợ tải **ảnh PNG/JPEG/WebP tối đa 512KB** trong chat và bằng chứng khiếu nại; đã gỡ tính năng gửi liên kết video. Escrow vẫn 7 ngày (168 giờ). Kết quả kiểm thử và yêu cầu staging: xem `docs/VNHOST_MARKETPLACE_V45_IMAGE_ONLY.md`. Các báo cáo V4.2–V4.4 trong thư mục chỉ để tham khảo lịch sử.

> **VNHost Marketplace V4.3:** chính sách giữ tiền mặc định **168 giờ (7 ngày)** từ khi giao hàng hoàn tất. Nghiêm cấm triển khai production trước khi kiểm thử staging. Xem `docs/VNHOST_MARKETPLACE_V43_RELEASE_REPORT.md` để biết công việc đã sửa, giới hạn kiểm thử, migration đơn cũ và điều kiện nghiệm thu. ZIP phát hành không kèm `.env`.

# DevStore V2

> **Hướng dẫn đọc mã nguồn VNHost bằng tiếng Việt:**
> [Sơ đồ module, luồng Marketplace/Community và cách định dạng code](docs/HUONG_DAN_DOC_CODE_VNHOST.md).
> [Quy ước đặt tên và chú thích](docs/QUY_TAC_DAT_TEN_VA_COMMENT_VI.md).
> Phiên bản này ưu tiên *dễ đọc code*, không thay đổi chính sách tiền và kho.

Dashboard quản lý dịch vụ mã nguồn, website, logo, cronjob, tên miền.

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack)
- **Styling**: Tailwind CSS v4 + shadcn/ui
- **Backend**: tRPC v11 + MongoDB (Mongoose)
- **Auth**: JWT httpOnly cookies + middleware protection
- **UI**: Sonner (toast), nextjs-toploader (progress bar)

## Yêu cầu

- Node.js >= 22 (khuyến nghị; CI dùng Node.js 22)
- MongoDB (local hoặc Atlas)

## Setup Production

### 1. Clone repo

```bash
git clone https://github.com/vnhostvn-cyber/smmpanel.git
cd smmpanel
```

### 2. Install dependencies

```bash
npm install
```

### 3. Tạo file `.env`

```env
NODE_ENV=production
NEXT_PUBLIC_APP_URL=https://yourdomain.com
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/devstore?retryWrites=true&w=majority
JWT_SECRET=your-super-secret-key-min-32-chars
```

### 4. Build

```bash
npm run build
```

### 5. Start production server

```bash
npm start
```

Mặc định chạy port 3000. Dùng reverse proxy (Nginx/Caddy) trỏ domain vào.

**Lưu ý VPS power actions:** lệnh Start/Stop/Restart được đưa vào MongoDB queue và xử lý bởi worker khởi động trong `server.ts`. Vì vậy production phải dùng `npm start` (custom server trong repository), không thay bằng `next start`. Giữ `VPS_ACTION_WORKER` unset hoặc đặt `true`; nếu đặt `false`, job sẽ được ghi nhận nhưng không được xử lý.

### 6. Chạy với PM2 (recommended)

```bash
npm install -g pm2
pm2 start npm --name "devstore" -- start
pm2 save
pm2 startup
```

## Setup Development

```bash
npm install
npm run dev
```

Truy cập `http://localhost:3000`

## Cấu trúc thư mục

```
src/
├── app/                  # Next.js App Router pages
│   ├── api/trpc/         # tRPC HTTP handler
│   ├── authentication/   # Login, Register
│   └── dashboard/        # Protected dashboard
├── components/           # UI components
│   ├── icons/            # Pure SVG icon components
│   ├── dashboard/        # Dashboard-specific components
│   └── ui/               # shadcn/ui primitives
├── controllers/          # Business logic (MVC)
├── models/               # Mongoose models
├── trpc/                 # tRPC setup + routers
│   ├── init.ts           # Context, procedures
│   ├── client.tsx        # Client provider
│   └── routers/          # Feature routers
├── lib/                  # DB connection, utilities
└── middleware.ts         # Route protection
```

## Environment Variables

| Variable | Mô tả |
|----------|--------|
| `NODE_ENV` | `development` hoặc `production` |
| `NEXT_PUBLIC_APP_URL` | URL public của app |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | Secret key cho JWT (min 32 chars) |
| `SERVICE_COMMERCE_ENABLED` | Bật checkout dịch vụ; production cần kết hợp với các cờ dịch vụ riêng |
| `SERVICE_PROVISION_MODE` | `disabled` hoặc `live`; provisioning provider chỉ hoạt động khi đặt `live` |
| `ALLOW_PRODUCTION_SERVICE_PROVISIONING` | Cờ xác nhận cho phép tạo tài nguyên thật tại provider |
| `SERVICE_HOSTING_COMMERCE_ENABLED` | Bật checkout Hosting |
| `SERVICE_VPS_COMMERCE_ENABLED` | Bật checkout VPS |
| `VPS_ACTION_WORKER` | Bật worker xử lý Start/Stop/Restart VPS; mặc định `true`, không đặt `false` trong production |
| `VPS_ACTION_WORKER_CONCURRENCY` | Số thao tác nguồn VPS xử lý đồng thời; mặc định 4, tối đa 12 |
| `HOSTING_PROVISION_WORKER` | Bật worker khởi tạo Hosting |
| `VPS_PROVISION_WORKER` | Bật worker khởi tạo VPS |
| `HOSTING_PROVISION_CONCURRENCY` / `VPS_PROVISION_CONCURRENCY` | Số job xử lý đồng thời |
| `WHM_API_TIMEOUT_MS` / `VPS_API_TIMEOUT_MS` | Timeout gọi API provider |

### Điều kiện bật provisioning production

Chỉ bật provisioning live khi cả ba điều kiện sau được cấu hình rõ ràng:

```env
SERVICE_COMMERCE_ENABLED=true
SERVICE_PROVISION_MODE=live
ALLOW_PRODUCTION_SERVICE_PROVISIONING=true
```

Sau đó bật riêng commerce và worker cho dịch vụ cần vận hành:

```env
SERVICE_HOSTING_COMMERCE_ENABLED=true
SERVICE_VPS_COMMERCE_ENABLED=true
HOSTING_PROVISION_WORKER=true
VPS_PROVISION_WORKER=true
```

Nếu chưa sẵn sàng gọi provider thật, giữ các cờ commerce/worker ở `false`.


## Đẩy source lên GitHub và kiểm tra build (P43)

Sau khi giải nén gói P43, trên máy có Git và quyền ghi repo `vnhostvn-cyber/smmpanel`:

```bash
node scripts/repo-upload-preflight.mjs
bash scripts/push-source-to-github.sh
```

Script clone nhánh `main` của repo về một thư mục tạm, chép source (bỏ secrets, build output, `.git`), commit và push **không force**. Khi GitHub Actions chạy, xem workflow `VNHost V4.5.4 - verify source (strict CI)` và workflow `SMM P37` để xác minh build, MongoDB staging. Cần cấu hình secrets trên môi trường chạy riêng và nghiệm thu thật trước khi mở giao dịch SMM production. Không cho script đọc hay commit bất kỳ `.env` chứa secrets.

Chi tiết kiểm tra nguồn và hướng dẫn triển khai GitHub: `SMM_P43_RELEASE_NOTES.md`.

## P45 bước 3 — hồ sơ đối soát UNKNOWN production

Xem `SMM_P45_STAGE3_RELEASE_NOTES.md` và `docs/SMM_P45_LIVE_ROLLOUT.md`. Mã nguồn có hai-admin review và release RESERVE có transaction, nhưng cần thử MongoDB/NCC thật, hoàn tiền sau CAPTURE và nghiệm thu bảo mật trước khi xem là production-ready. ZIP đi kèm `.env` placeholder; **không commit `.env` lên GitHub**.


## P45.5 SMM live aftercare (source integration, not production certified)

See `SMM_P45_STAGE5_RELEASE_NOTES.md` and `docs/SMM_P45_LIVE_ROLLOUT.md` for real CANCEL/REFILL outbox worker, one-shot approval, database migration, `.env` flags and outstanding production acceptance checks.

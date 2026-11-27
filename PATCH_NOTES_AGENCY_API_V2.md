# VNHost Agency API v2 — Credentials, Service Operations & Webhooks

Ngày cập nhật: 14/11/2026

## Hoàn thành

- Chuyển REST gateway Agency sang `api-username`, `api-app`, `api-secret` + `auth-token`.
- Bổ sung model/service quản lý API credential, hash secret, rotate/revoke, scope, IP whitelist và rate limit.
- Giữ migration credential từ API Key cũ khi owner vẫn có plaintext secret cũ.
- Bổ sung renew/cancel cho Hosting và VPS với operation ledger và idempotency.
- Bổ sung webhook subscription, test, delivery history và manual retry.
- Delivery có HMAC-SHA256, stable event ID, retry tối đa 8 lần, Retry-After và kiểm tra URL chống SSRF/private network.
- Phát event riêng cho order-created và provisioning-created để không nhầm đơn đã nhận với tài nguyên đã active.
- Cập nhật tài liệu Developer API sang cơ chế credential mới.

## Kiểm tra còn giới hạn

Môi trường bàn giao không có `node_modules`; vì vậy chưa chạy được `npm run typecheck`, `npm run lint` hoặc `npm run build` một cách đáng tin cậy. Cần chạy đầy đủ trên CI/staging sau `npm ci`.

## Việc cần kiểm thử staging

1. Tạo/rotate/revoke credential từ Profile.
2. Lấy JWT và gọi toàn bộ route Agency với đủ bốn header.
3. Replay renew/cancel cùng Idempotency-Key.
4. Kiểm tra webhook signature, duplicate event, retry và Retry-After.
5. Kiểm tra provisioning thật với WHM và các provider VPS.

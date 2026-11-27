/**
 * Cổng bật/tắt nghiệp vụ Hosting/VPS (port từ vnhost.vn).
 *
 * Nguyên tắc: mặc định TẮT. Không trừ tiền, không gọi nhà cung cấp
 * cho tới khi admin bật tường minh bằng biến môi trường.
 *
 * Biến môi trường (đã khai báo sẵn trong .env):
 *  - SERVICE_COMMERCE_ENABLED              : tương thích cũ; bật mặc định cho cả dịch vụ nếu không có cờ riêng
 *  - SERVICE_HOSTING_COMMERCE_ENABLED      : bật/tắt checkout Hosting riêng
 *  - SERVICE_VPS_COMMERCE_ENABLED          : bật/tắt checkout VPS riêng
 *  - SERVICE_PROVISION_MODE                : disabled | dry-run | live
 *  - ALLOW_PRODUCTION_SERVICE_PROVISIONING : chốt an toàn cuối cùng cho chế độ live
 *  - SERVICE_LIFECYCLE_WORKER              : cron gia hạn/hủy theo vòng đời
 */
import { TRPCError } from "@trpc/server"

export type ServiceProvisionMode = "disabled" | "dry-run" | "live"

function readFlag(name: string, fallback = false): boolean {
  const raw = (process.env[name] ?? "").trim().toLowerCase()
  if (!raw) return fallback
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on"
}

/** Nghiệp vụ mua Hosting/VPS có được bật không (tương thích ngược). */
export function isServiceCommerceEnabled(): boolean {
  return readFlag("SERVICE_COMMERCE_ENABLED", false)
}

/** Checkout Hosting có được bật không. */
export function isHostingCommerceEnabled(): boolean {
  return readFlag("SERVICE_HOSTING_COMMERCE_ENABLED", isServiceCommerceEnabled())
}

/** Checkout VPS có được bật không. */
export function isVpsCommerceEnabled(): boolean {
  return readFlag("SERVICE_VPS_COMMERCE_ENABLED", isServiceCommerceEnabled())
}

/** Chế độ provisioning tới nhà cung cấp. */
export function getServiceProvisionMode(): ServiceProvisionMode {
  const raw = (process.env.SERVICE_PROVISION_MODE ?? "").trim().toLowerCase()
  if (raw === "live") return "live"
  if (raw === "dry-run" || raw === "dry_run" || raw === "dryrun") return "dry-run"
  return "disabled"
}

/** Worker vòng đời (gia hạn/hủy) có được bật không. */
export function isLifecycleWorkerEnabled(): boolean {
  return readFlag("SERVICE_LIFECYCLE_WORKER", false)
}

/**
 * Chỉ true khi mọi cổng đều mở: commerce bật + mode live + cho phép production.
 * Đây là điều kiện DUY NHẤT để thực sự gọi nhà cung cấp tạo/hủy VPS.
 */
export function isProviderProvisioningEnabled(): boolean {
  return (
    isServiceCommerceEnabled() &&
    getServiceProvisionMode() === "live" &&
    readFlag("ALLOW_PRODUCTION_SERVICE_PROVISIONING", false)
  )
}

/** Message gốc của vnhost.vn khi hệ thống chặn mua dịch vụ. */
export const READ_ONLY_MESSAGE = "Hệ thống đang ở chế độ chỉ đọc"

/** Guard tương thích ngược cho endpoint mua dịch vụ chung. */
export function assertServiceCommerceEnabled(): void {
  if (!isServiceCommerceEnabled()) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: READ_ONLY_MESSAGE })
  }
}

/** Guard riêng cho checkout Hosting. */
export function assertHostingCommerceEnabled(): void {
  if (!isHostingCommerceEnabled()) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: READ_ONLY_MESSAGE })
  }
}

/** Guard riêng cho checkout VPS. */
export function assertVpsCommerceEnabled(): void {
  if (!isVpsCommerceEnabled()) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: READ_ONLY_MESSAGE })
  }
}

/**
 * Guard cho bước gọi nhà cung cấp (tạo/hủy/gia hạn hạ tầng).
 * Khi chưa bật live, service vẫn ghi đơn ở trạng thái chờ và KHÔNG gọi provider.
 */
export function assertProviderProvisioningEnabled(): void {
  if (!isProviderProvisioningEnabled()) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "Chức năng khởi tạo dịch vụ tại nhà cung cấp đang tạm đóng",
    })
  }
}

import { TRPCError } from "@trpc/server"
import { logger } from "@/lib/logger"
import { isValidObjectId, type Types } from "mongoose"
import { HostingOrder, VpsOrder } from "@/models/service-order.model"
import { LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { User } from "@/models/user.model"
import { decryptValue, encryptValue } from "@/lib/encryption"
import { deductBalanceAtomic, refundBalance, logBalanceChange } from "@/services/balance.service"
import { validateCouponForUser, commitCouponUsage } from "@/services/coupon.service"
import { resolveHostingDurationPrice } from "@/services/hosting-durations.service"
import { assertProviderProvisioningEnabled } from "@/lib/service-commerce-flags"
import { readCpanelDiskQuota, readWhmAccountDisk, readWhmBandwidth } from "@/lib/hosting-resource-stats"
import { enqueueHostingProvision } from "@/services/hosting-provision.service"
import { notifyRenewHosting, notifyRenewVps, notifyUpgradeVps } from "@/services/notify.service"
import {
  changeHostingPassword,
  changeHostingPackage,
  modifyHostingDomain,
  removeHosting,
  suspendHosting,
  unsuspendHosting,
  loadWhmCredentials,
  whmSucceeded,
  whmMessage,
  createUserSession,
  addAddonDomain,
  addSubDomain,
  addCronJob,
  accountSummary,
  getCpanelDisk,
  getWhmBandwidth,
  blockCpanelIp,
  unblockCpanelIp,
  createHosting,
} from "@/services/providers/whm.client"
import {
  getProviderOsList,
  getProviderVps,
  providerSucceeded,
  providerMessage,
  providerDiagnosticMessage,
  vpsAction,
  renewVps,
  rebuildVps,
  upgradeVps,
  getProviderRebuildOs,
  type VpsActionInput,
  ProviderHttpError,
} from "@/services/providers/vps-agency.client"
import {
  resolveVpsRenewalPricing,
  listVpsRenewalOptions,
  normalizeBillingCycle,
  cycleDays,
  cycleMonths,
} from "@/lib/vps-renewal"
import { enqueueVpsPowerAction } from "@/services/vps-action.service"
import {
  assertVpsProviderNotBlocked,
  isProviderInsufficientBalanceError,
  recordVpsProviderInsufficientBalance,
  sendVpsProviderErrorTelegram,
  sendVpsProviderSpamBlockedTelegram,
  shouldSendVpsProviderErrorTelegram,
} from "@/lib/vps-insufficient-balance"

function requireActive(status: string) {
  if (status !== "active") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Dịch vụ chưa ở trạng thái hoạt động" })
  }
}

function isVpsPackage(pkg: any) {
  return pkg?.features?.serviceType === "vps" || pkg?.features?.type === "vps"
}

function parseVpsExpiryTime(value: unknown): number {
  if (!value) return 0
  if (value instanceof Date) {
    const time = value.getTime()
    return Number.isFinite(time) ? time : 0
  }

  const raw = String(value).trim()
  if (!raw) return 0

  // Providers return either ISO dates or DD-MM-YYYY strings.
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (dmy) {
    const day = Number(dmy[1])
    const month = Number(dmy[2])
    const year = Number(dmy[3])
    const parsed = new Date(year, month - 1, day, 23, 59, 59, 999)
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed.getTime()
    }
    return 0
  }

  const isoDateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1])
    const month = Number(isoDateOnly[2])
    const day = Number(isoDateOnly[3])
    const parsed = new Date(year, month - 1, day, 23, 59, 59, 999)
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed.getTime()
    }
    return 0
  }

  const parsed = new Date(raw)
  const time = parsed.getTime()
  return Number.isFinite(time) ? time : 0
}

export function calculateVpsUpgradeQuote(
  order: any,
  rawCpu: number,
  rawRam: number,
  rawDisk: number
) {
  // Giới hạn max theo yêu cầu: CPU tối đa 16 (quá 16 tự về 16), RAM tối đa 16 (quá 16 tự về 16), Disk tối đa 200 (quá 200 tự về 200)
  const cpu = Math.min(16, Math.max(0, Math.floor(Number(rawCpu || 0))))
  const ram = Math.min(16, Math.max(0, Math.floor(Number(rawRam || 0))))
  const disk = Math.min(200, Math.max(0, Math.floor(Number(rawDisk || 0))))

  if (cpu + ram + disk <= 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Vui lòng chọn ít nhất một thông số tài nguyên cần nâng cấp (CPU, RAM hoặc Disk)",
    })
  }

  // Lấy thời hạn hết hạn hiện tại
  const expiryDate =
    order.expiredAt ||
    order.endDate ||
    order.info?.next_due ||
    order.info?.["next-due-date"] ||
    order.info?.next_due_date

  const expiryTime = parseVpsExpiryTime(expiryDate)
  const now = Date.now()

  const cycle = normalizeBillingCycle(order.billingCycle || order.info?.["billing-cycle"] || "monthly")
  const fullCycleDays = Math.max(30, cycleDays(cycle))
  const orderMarkedExpired = String(order.status || "").toLowerCase() === "expired"
  const hasFutureExpiry = !orderMarkedExpired && expiryTime > now
  const termExpired = orderMarkedExpired || (expiryTime > 0 && !hasFutureExpiry)
  // After expiry, charge a full current billing cycle for added resources.
  // Never calculate a negative/near-zero amount from an expired term.
  const dayLeft = hasFutureExpiry
    ? Math.max(1, Math.min(fullCycleDays, Math.ceil((expiryTime - now) / (1000 * 60 * 60 * 24))))
    : termExpired
      ? fullCycleDays
      : 30

  // Đơn giá chuẩn:
  // CPU: 25.000đ/core/tháng
  // RAM: 25.000đ/GB/tháng
  // DISK: 15.000đ/10GB/tháng (1.500đ/GB/tháng)
  const cpuRateMonthly = 25000
  const ramRateMonthly = 25000
  const diskRatePer10Gb = 15000
  const diskRatePerGb = 1500

  const diskGb = disk
  const monthlyAddon =
    cpu * cpuRateMonthly +
    ram * ramRateMonthly +
    Math.round(diskGb * diskRatePerGb)

  const months = Math.max(1, cycleMonths(cycle))
  const fullCycleAddonAmount = monthlyAddon * months
  const proration = hasFutureExpiry
    ? Math.min(1, Math.max(0.02, dayLeft / fullCycleDays))
    : termExpired
      ? 1
      : Math.min(1, Math.max(0.02, dayLeft / fullCycleDays))
  const amountToPay = Math.max(1000, Math.round(fullCycleAddonAmount * proration))

  return {
    amountToPay,
    dayLeft,
    fullCycleDays,
    diskGb,
    monthlyAddon,
    fullCycleAddonAmount,
    billingBasis: termExpired ? "full-cycle" : "remaining-term",
    rates: {
      cpuRateMonthly,
      ramRateMonthly,
      diskRatePer10Gb,
      diskRatePerGb,
    },
  }
}

export async function runCustomerServiceAction(
  userId: Types.ObjectId | string,
  type: "hosting" | "vps",
  id: string,
  action: string,
  data: Record<string, unknown> = {},
  isAdmin = false
) {
  assertProviderProvisioningEnabled()

  if (type === "hosting") {
    let order: any = null
    const userFilter = isAdmin ? {} : { userId }
    if (isValidObjectId(id)) {
      order = await HostingOrder.findOne({ _id: id, ...userFilter, trash: 0 })
    }
    if (!order) {
      const legacyNum = Number(id)
      const orConditions: any[] = [{ orderId: id }, { legacyId: id }, { domain: id }, { domainName: id }]
      if (!Number.isNaN(legacyNum) && legacyNum > 0) {
        orConditions.push({ id: legacyNum }, { legacyId: legacyNum })
      }
      order = await HostingOrder.findOne({
        $or: orConditions,
        ...userFilter,
        trash: 0,
      })
    }
    if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy dịch vụ" })

    // Handle async reinstall / reset
    if (action === "reinstall" || action === "3") {
      if (order.status === "pending" || order.provisioningState === "queued") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Dịch vụ đang trong quá trình cài đặt lại, vui lòng đợi trong giây lát",
        })
      }
      order.status = "pending"
      order.provisioningState = "queued"
      await order.save()
      await enqueueHostingProvision(order._id)
      return {
        success: true,
        message: "Yêu cầu cài đặt lại Hosting đã được tiếp nhận. Hệ thống đang tiến hành xử lý trong nền.",
      }
    }

    const exemptActionsFromActiveCheck = [
      "renew",
      "4",
      "renewOptions",
      "renewal-options",
      "autoRenew",
      "toggleAutoRenew",
      "15",
      "unsuspend",
      "cancel",
      "delete",
    ]
    if (!exemptActionsFromActiveCheck.includes(action)) {
      requireActive(order.status)
    }
    if (!order.username) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tài khoản Hosting chưa được khởi tạo" })
    }

    const serverId = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")
    const credentials = await loadWhmCredentials(serverId)

    if (action === "cpanelLogin" || action === "login" || action === "cpanel_login" || action === "1") {
      const app = typeof data.app === "string" && data.app ? data.app : undefined
      const sessionRes = await createUserSession(credentials, order.username, "cpaneld", app)
      const url = sessionRes?.data?.url
      if (!url) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: whmMessage(sessionRes, "Không thể tạo phiên đăng nhập cPanel"),
        })
      }
      return { success: true, url, message: "Tạo phiên đăng nhập cPanel thành công" }
    }

    if (action === "autoRenew" || action === "toggleAutoRenew" || action === "15") {
      const enabled = Boolean(
        data.enabled === true ||
        data.enabled === 1 ||
        String(data.enabled || "").toLowerCase() === "true" ||
        String(data.enabled || "") === "1"
      )
      order.extend = enabled ? 1 : 0
      await order.save()
      return {
        success: true,
        autoRenew: enabled,
        message: enabled ? "Đã bật tự động gia hạn Hosting" : "Đã tắt tự động gia hạn Hosting",
      }
    }

    if (action === "changePassword" || action === "2") {
      const password = String(data.password ?? "")
      if (password.length < 8 || password.length > 128) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Mật khẩu phải dài từ 8 đến 128 ký tự" })
      }
      const response = await changeHostingPassword(credentials, order.username, password)
      if (!whmSucceeded(response)) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: whmMessage(response) })
      }
      order.passwordEnc = encryptValue(password)
      await order.save()
      return { success: true, message: "Đổi mật khẩu hosting thành công" }
    }

    if (action === "changeDomain" || action === "11") {
      const domain = String(data.domain ?? "").trim().toLowerCase()
      if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Tên miền không hợp lệ" })
      }
      const response = await modifyHostingDomain(credentials, order.username, domain)
      if (!whmSucceeded(response)) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: whmMessage(response) })
      }
      order.domainName = domain
      await order.save()
      return { success: true, message: "Đổi tên miền chính thành công" }
    }

    if (action === "addonDomain" || action === "8") {
      const domain = String(data.domain ?? "").trim().toLowerCase()
      if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Tên miền addon không hợp lệ" })
      }
      const addonRes = await addAddonDomain(credentials, order.username, domain)
      if (addonRes?.cpanelresult?.data?.[0]?.result === 0 || addonRes?.cpanelresult?.error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: addonRes?.cpanelresult?.data?.[0]?.reason || addonRes?.cpanelresult?.error || "Thêm tên miền phụ thất bại",
        })
      }
      return { success: true, message: "Thêm tên miền phụ (Addon Domain) thành công" }
    }

    if (action === "subdomain" || action === "9") {
      const subdomain = String(data.subdomain ?? "").trim().toLowerCase()
      const rootDomain = String(data.rootDomain ?? order.domainName).trim().toLowerCase()
      if (!/^[a-z0-9-]+$/.test(subdomain)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Subdomain chỉ chứa ký tự chữ thường, số và dấu gạch nối" })
      }
      const subRes = await addSubDomain(credentials, order.username, subdomain, rootDomain)
      if (subRes?.cpanelresult?.data?.[0]?.result === 0 || subRes?.cpanelresult?.error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: subRes?.cpanelresult?.data?.[0]?.reason || subRes?.cpanelresult?.error || "Tạo subdomain thất bại",
        })
      }
      return { success: true, message: `Tạo subdomain ${subdomain}.${rootDomain} thành công` }
    }

    if (action === "cronjob" || action === "10") {
      const minute = Math.max(1, Math.min(60, Number(data.minute ?? data.cronTime) || 15))
      let command = String(data.command ?? data.cronLink ?? "").trim()
      if (data.cronLink && !data.command) {
        command = `curl -s "${data.cronLink}" >/dev/null 2>&1`
      }
      if (!command) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Lệnh cron job không được để trống" })
      }
      const cronRes = await addCronJob(credentials, order.username, minute, command)
      if (cronRes?.cpanelresult?.error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: cronRes.cpanelresult.error })
      }
      return { success: true, message: "Thêm cron job thành công" }
    }

    if (action === "blockIp" || action === "13") {
      const ip = String(data.ip ?? "").trim()
      if (!/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Địa chỉ IP không hợp lệ" })
      }
      const blockRes: any = await blockCpanelIp(credentials, order.username, ip)
      if (blockRes?.result?.status === 0 || (Array.isArray(blockRes?.result?.errors) && blockRes.result.errors.length > 0)) {
        const errMsg = blockRes?.result?.errors?.join("; ") || "Chặn IP thất bại trên máy chủ"
        throw new TRPCError({ code: "BAD_REQUEST", message: errMsg })
      }
      return { success: true, message: `Đã thêm IP ${ip} vào danh sách chặn`, data: blockRes }
    }

    if (action === "unblockIp" || action === "14") {
      const ip = String(data.ip ?? "").trim()
      if (!/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Địa chỉ IP không hợp lệ" })
      }
      const unblockRes: any = await unblockCpanelIp(credentials, order.username, ip)
      if (unblockRes?.result?.status === 0 || (Array.isArray(unblockRes?.result?.errors) && unblockRes.result.errors.length > 0)) {
        const errMsg = unblockRes?.result?.errors?.join("; ") || "Gỡ chặn IP thất bại trên máy chủ"
        throw new TRPCError({ code: "BAD_REQUEST", message: errMsg })
      }
      return { success: true, message: `Đã gỡ chặn IP ${ip}`, data: unblockRes }
    }

    if (action === "usageStats" || action === "syncResources" || action === "12") {
      const [summaryRes, diskRes, bwRes] = await Promise.allSettled([
        accountSummary(credentials, order.username),
        getCpanelDisk(credentials, order.username),
        getWhmBandwidth(credentials, order.username),
      ])

      const diskFromQuota = diskRes.status === "fulfilled"
        ? readCpanelDiskQuota(diskRes.value)
        : { usedBytes: null, limitBytes: null, limitKnown: false, unlimited: false }
      const diskFromWhm = summaryRes.status === "fulfilled"
        ? readWhmAccountDisk(summaryRes.value, order.username)
        : { usedBytes: null, limitBytes: null, limitKnown: false, unlimited: false }
      const bandwidth = bwRes.status === "fulfilled"
        ? readWhmBandwidth(bwRes.value, order.username)
        : { usedBytes: null, limitBytes: null, limitKnown: false, unlimited: false }

      // Ưu tiên quota UAPI (bytes/MB rõ ràng), dùng accountsummary làm fallback.
      // Một số cấu hình quota trả 0 khi quota filesystem chưa được bật; nếu accountsummary
      // có số liệu dương thì ưu tiên số liệu WHM thay vì hiển thị nhầm 0 MB.
      const diskUsedBytes = diskFromQuota.usedBytes === 0 && (diskFromWhm.usedBytes ?? 0) > 0
        ? diskFromWhm.usedBytes
        : diskFromQuota.usedBytes ?? diskFromWhm.usedBytes
      let diskLimitBytes = diskFromQuota.limitKnown ? diskFromQuota.limitBytes : diskFromWhm.limitBytes
      let diskLimitKnown = diskFromQuota.limitKnown || diskFromWhm.limitKnown
      let diskUnlimited = diskFromQuota.limitKnown ? diskFromQuota.unlimited : diskFromWhm.unlimited
      const bwUsedBytes = bandwidth.usedBytes
      let bwLimitBytes = bandwidth.limitBytes
      let bwLimitKnown = bandwidth.limitKnown
      let bwUnlimited = bandwidth.unlimited

      const pkgFallback: any = await LegacyHostingPackage.findOne({
        $or: [
          { legacyId: order.packageId },
          { legacyId: Number(order.packageId) || -1 },
          ...(isValidObjectId(String(order.packageId)) ? [{ _id: order.packageId }] : []),
        ],
      }).lean().catch(() => null)

      // Dùng giới hạn của gói nếu WHM báo unlimited hoặc không có limit cụ thể.
      if ((!bwLimitKnown || bwUnlimited) && pkgFallback?.bandwidthGb && Number(pkgFallback.bandwidthGb) > 0 && Number(pkgFallback.bandwidthGb) < 100000) {
        bwLimitBytes = Number(pkgFallback.bandwidthGb) * 1024 * 1024 * 1024
        bwLimitKnown = true
        bwUnlimited = false
      }
      if ((!diskLimitKnown || diskUnlimited) && pkgFallback?.diskMb && Number(pkgFallback.diskMb) > 0) {
        diskLimitBytes = Number(pkgFallback.diskMb) * 1024 * 1024
        diskLimitKnown = true
        diskUnlimited = false
      }

      return {
        success: true,
        silent: true,
        summary: summaryRes.status === "fulfilled" ? summaryRes.value : null,
        bandwidth: bwRes.status === "fulfilled" ? bwRes.value : null,
        stats: {
          diskUsedBytes,
          diskLimitBytes: diskLimitBytes ?? 0,
          diskUsedMb: diskUsedBytes === null ? null : diskUsedBytes / 1024 / 1024,
          diskLimitMb: diskLimitBytes === null ? null : diskLimitBytes / 1024 / 1024,
          bwUsedBytes,
          bwLimitBytes: bwLimitBytes ?? 0,
          diskKnown: diskUsedBytes !== null,
          bandwidthKnown: bwUsedBytes !== null,
          diskLimitKnown,
          bandwidthLimitKnown: bwLimitKnown,
          diskUnlimited,
          bandwidthUnlimited: bwUnlimited,
        },
        warnings: {
          disk: diskUsedBytes === null ? "WHM/cPanel chưa trả về số liệu dung lượng hợp lệ" : null,
          bandwidth: bwUsedBytes === null ? "WHM chưa trả về số liệu băng thông hợp lệ" : null,
        },
      }
    }

    if (action === "renew" || action === "4") {
      const months = Math.max(1, Number(data.months ?? data.month ?? 1))
      const packageOrConditions: any[] = [
        { legacyId: order.packageId },
        { legacyId: Number(order.packageId) || -1 },
      ]
      if (isValidObjectId(String(order.packageId))) {
        packageOrConditions.unshift({ _id: order.packageId })
      }
      const pkg: any = await LegacyHostingPackage.findOne({
        $or: packageOrConditions,
      }).lean()

      const orderMonth = Number(order.month) || 1
      const orderPrice = Number(order.price || order.total || 0)
      const pkgMonthlyPrice = Number(pkg?.price || 0)
      const monthlyUnitPrice = pkgMonthlyPrice > 0
        ? pkgMonthlyPrice
        : (orderMonth > 0 ? Math.round(orderPrice / orderMonth) : orderPrice)

      let totalCost = monthlyUnitPrice * months
      if (pkg?.legacyId) {
        try {
          const duration = await resolveHostingDurationPrice(pkg.legacyId, months, monthlyUnitPrice)
          if (duration && Number(duration.price) > 0) {
            totalCost = Math.round(Number(duration.price))
          }
        } catch (error) {
          if (months > 1) throw error
          totalCost = monthlyUnitPrice
        }
      }

      let discountAmount = 0
      let couponRes: any = null
      const couponCode = String(data.coupon || data.couponCode || "").trim()
      if (couponCode) {
        couponRes = await validateCouponForUser(userId, couponCode, totalCost, "hosting", { action: "renewal" })
        discountAmount = couponRes.discountAmount
      }
      const finalCost = Math.max(0, totalCost - discountAmount)

      const deductRes = await deductBalanceAtomic(userId, finalCost)
      if (!deductRes) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Số dư không đủ để gia hạn (${finalCost.toLocaleString("vi-VN")} VNĐ). Vui lòng nạp thêm tiền.`,
        })
      }

      logBalanceChange({
        userId,
        moneyBefore: deductRes.moneyBefore,
        moneyAfter: deductRes.moneyAfter,
        moneyChange: -finalCost,
        content: `Gia hạn Hosting ${order.domain} (${months} tháng)` + (couponRes ? ` (Mã: ${couponRes.code} -${couponRes.discount}%)` : ""),
        module: "hosting",
        orderId: String(order._id),
      })

      if (couponRes) {
        await commitCouponUsage(couponRes.couponId, userId, String(order._id)).catch(() => {})
      }

      const currentEnd = order.endDate ? new Date(order.endDate).getTime() : Date.now()
      const newEndDate = new Date(Math.max(Date.now(), currentEnd) + months * 30 * 24 * 60 * 60 * 1000)

      order.endDate = newEndDate
      order.status = "active"
      if (order.username) {
        try {
          await unsuspendHosting(credentials, order.username)
        } catch {
          // ignore provider unsuspend error if already active or provider unreachable
        }
      }
      await order.save()

      void notifyRenewHosting({
        userId,
        orderId: order.orderId,
        packageName: order.packageName,
        domainName: order.domainName || order.domain || "",
        months,
        total: finalCost,
      })

      return {
        success: true,
        message: `Gia hạn Hosting thành công thêm ${months} tháng. Hạn mới: ${newEndDate.toLocaleDateString("vi-VN")}`,
        months,
        amount: finalCost,
        newEndDate,
        status: order.status,
      }
    }

    if (action === "quoteUpgrade" || action === "quote-upgrade") {
      const rawPkg = data.packageId ?? data.package ?? ""
      const pkg: any = await LegacyHostingPackage.findOne({
        $or: [
          { legacyId: rawPkg },
          { legacyId: Number(rawPkg) || -1 },
          ...(isValidObjectId(String(rawPkg)) ? [{ _id: rawPkg }] : []),
        ],
        active: true,
      }).lean()
      if (!pkg || isVpsPackage(pkg)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Gói Hosting được chọn không hợp lệ" })
      }

      const now = new Date()
      const endDate = order.endDate ? new Date(order.endDate) : now
      const daysRemaining = Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))

      const oldOrderMonth = Number(order.month) || 1
      const oldMonthlyPrice = Number(order.price || order.total || 0) / oldOrderMonth || 0
      const newMonthlyPrice = Number(pkg.price || 0)

      const oldDailyPrice = oldMonthlyPrice / 30
      const oldSurplus = Math.round(oldDailyPrice * daysRemaining)

      const isDowngrade = newMonthlyPrice < oldMonthlyPrice
      let upgradeFee = 0
      let newDaysRemaining = 0
      let newEndDate = order.endDate

      if (isDowngrade) {
        const newDailyPrice = newMonthlyPrice > 0 ? newMonthlyPrice / 30 : (oldDailyPrice || 1)
        newDaysRemaining = Math.max(1, Math.round(oldSurplus / newDailyPrice))
        newEndDate = new Date(now.getTime() + newDaysRemaining * 24 * 60 * 60 * 1000)
        upgradeFee = 0
      } else {
        const newPackageCost = newMonthlyPrice * 1
        upgradeFee = Math.max(0, newPackageCost - oldSurplus)
        newEndDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
      }

      return {
        success: true,
        quote: {
          isDowngrade,
          oldPackageName: order.infoPackage?.name || "Gói hiện tại",
          newPackageName: pkg.name,
          oldMonthlyPrice,
          newMonthlyPrice,
          daysRemaining,
          oldDailyPrice,
          oldSurplus,
          upgradeFee,
          newDaysRemaining,
          newEndDate,
        },
      }
    }

    if (action === "changePackage" || action === "upgrade" || action === "5") {
      const rawPkg = data.packageId ?? data.package ?? ""
      const pkg: any = await LegacyHostingPackage.findOne({
        $or: [
          { legacyId: rawPkg },
          { legacyId: Number(rawPkg) || -1 },
          ...(isValidObjectId(String(rawPkg)) ? [{ _id: rawPkg }] : []),
        ],
        active: true,
      }).lean()
      const pkgName = String(pkg?.features?.packageName ?? pkg?.features?.whmPackage ?? pkg?.name ?? "")
      if (!pkg || !pkgName || isVpsPackage(pkg)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Gói Hosting được chọn không hợp lệ" })
      }

      const now = new Date()
      const endDate = order.endDate ? new Date(order.endDate) : now
      const daysRemaining = Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))

      const oldOrderMonth = Number(order.month) || 1
      const oldMonthlyPrice = Number(order.price || order.total || 0) / oldOrderMonth || 0
      const newMonthlyPrice = Number(pkg.price || 0)

      const oldDailyPrice = oldMonthlyPrice / 30
      const oldSurplus = Math.round(oldDailyPrice * daysRemaining)

      const isDowngrade = newMonthlyPrice < oldMonthlyPrice
      let upgradeFee = 0
      let newEndDate = order.endDate

      if (isDowngrade) {
        // Hạ cấp: Phí dư của gói cũ được quy ra thời hạn sử dụng tương ứng của gói mới
        const newDailyPrice = newMonthlyPrice > 0 ? newMonthlyPrice / 30 : (oldDailyPrice || 1)
        const newDaysRemaining = Math.max(1, Math.round(oldSurplus / newDailyPrice))
        newEndDate = new Date(now.getTime() + newDaysRemaining * 24 * 60 * 60 * 1000)
        upgradeFee = 0
      } else {
        // Nâng cấp:
        // 1. Phí gói mới = Phí hàng tháng x thời hạn (1 tháng)
        const newPackageCost = newMonthlyPrice * 1
        // 2. Phí dư gói cũ = Số tiền trung bình/ngày của gói cũ x Số ngày còn lại
        // 3. Phí nâng cấp = Phí gói mới - Phí dư gói cũ
        upgradeFee = Math.max(0, newPackageCost - oldSurplus)
        newEndDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

        if (upgradeFee > 0) {
          const deductRes = await deductBalanceAtomic(userId, upgradeFee)
          if (!deductRes) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: `Số dư không đủ để nâng cấp gói hosting. Phí cần thanh toán: ${upgradeFee.toLocaleString("vi-VN")} đ. Vui lòng nạp thêm tiền.`,
            })
          }
          logBalanceChange({
            userId,
            moneyBefore: deductRes.moneyBefore,
            moneyAfter: deductRes.moneyAfter,
            moneyChange: -upgradeFee,
            content: `Nâng cấp Hosting ${order.domainName || order.domain} lên gói ${pkg.name}`,
            module: "hosting",
            orderId: String(order._id),
          })
        }
      }

      const response = await changeHostingPackage(credentials, order.username, pkgName)
      if (!whmSucceeded(response)) {
        if (upgradeFee > 0) {
          await refundBalance(userId, upgradeFee)
        }
        throw new TRPCError({ code: "BAD_GATEWAY", message: whmMessage(response) })
      }

      order.packageId = pkg.legacyId ?? rawPkg
      order.price = newMonthlyPrice
      order.month = 1
      order.endDate = newEndDate
      order.infoPackage = {
        name: pkg.name,
        legacyId: pkg.legacyId,
      }
      await order.save()

      const successMsg = isDowngrade
        ? `Hạ cấp sang gói ${pkg.name} thành công. Thời hạn đã quy đổi đến ${newEndDate.toLocaleDateString("vi-VN")}.`
        : `Nâng cấp lên gói ${pkg.name} thành công!` + (upgradeFee > 0 ? ` Phí thanh toán: ${upgradeFee.toLocaleString("vi-VN")} đ.` : "")

      return {
        success: true,
        message: successMsg,
        upgradeFee,
        newEndDate,
      }
    }

    if (action === "transfer" || action === "6") {
      const targetEmail = String(data.email || "").trim().toLowerCase()
      if (!targetEmail) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng nhập email tài khoản nhận Hosting" })
      }
      const target = await User.findOne({ email: targetEmail }).select("_id email").lean()
      if (!target) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Tài khoản nhận không tồn tại" })
      }
      if (String(target._id) === String(userId)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể chuyển Hosting cho chính bạn" })
      }
      order.userId = target._id
      await order.save()
      return { success: true, message: `Chuyển quyền quản trị Hosting sang ${targetEmail} thành công!` }
    }

    if (action === "suspend") {
      const response = await suspendHosting(credentials, order.username, "Customer requested")
      if (!whmSucceeded(response)) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: whmMessage(response) })
      }
      order.status = "suspended"
      await order.save()
      return { success: true, message: "Đã tạm dừng hosting" }
    }

    if (action === "unsuspend") {
      const response = await unsuspendHosting(credentials, order.username)
      if (!whmSucceeded(response)) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: whmMessage(response) })
      }
      order.status = "active"
      await order.save()
      return { success: true, message: "Đã mở khóa hosting" }
    }

    if (action === "delete" || action === "cancel") {
      if (order.status === "cancelled") {
        return { success: true, alreadyCancelled: true, message: "Hosting đã được hủy trước đó", status: order.status }
      }
      const response = await removeHosting(credentials, order.username, 0)
      if (!whmSucceeded(response)) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: whmMessage(response, "WHM không xác nhận xóa tài khoản Hosting") })
      }
      order.status = "cancelled"
      order.extend = 0
      await order.save()
      return { success: true, message: "Nhà cung cấp đã xác nhận hủy Hosting", status: order.status }
    }

    throw new TRPCError({ code: "BAD_REQUEST", message: "Thao tác Hosting không được hỗ trợ" })
  }

  let order: any = null
  if (isValidObjectId(id)) {
    order = await VpsOrder.findOne({ _id: id, userId })
  }
  if (!order) {
    const legacyNum = Number(id)
    const orConditions: any[] = [{ orderId: id }, { legacyId: id }, { remoteId: id }, { vpsId: id }]
    if (!Number.isNaN(legacyNum) && legacyNum > 0) {
      orConditions.push(
        { id: legacyNum },
        { legacyId: legacyNum },
        { remoteId: String(legacyNum) },
        { vpsId: legacyNum }
      )
    }
    order = await VpsOrder.findOne({
      $or: orConditions,
      userId,
    })
  }
  if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy dịch vụ" })

  const subscriptionExpiryValue =
    order.expiredAt ||
    order.endDate ||
    order.info?.next_due ||
    order.info?.["next-due-date"] ||
    order.info?.next_due_date
  const subscriptionExpiryTime = parseVpsExpiryTime(subscriptionExpiryValue)
  const lifecycleStatus = String(order.status || "").toLowerCase()
  const subscriptionExpired =
    lifecycleStatus === "expired" ||
    (subscriptionExpiryTime > 0 && subscriptionExpiryTime < Date.now())
  const isRenewAction = action === "5" || action === "renew" || action === "renew-vps"
  const isRenewOptionsAction = action === "renewOptions" || action === "renewal-options"

  // A VPS past its paid term is renewal-only. Enforce this before OS lookup,
  // sync, quotes, cancellation, transfer and every provider management action.
  if (["cancelled", "cancel", "deleted"].includes(lifecycleStatus)) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "VPS đã bị hủy hoặc xóa vĩnh viễn, không thể tiếp tục thao tác.",
    })
  }
  if (subscriptionExpired && !isRenewAction && !isRenewOptionsAction) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Dịch vụ VPS đã hết hạn. Vui lòng gia hạn để tiếp tục sử dụng Công cụ quản lý.",
    })
  }

  if (action === "osList" || action === "os-list" || action === "check-os-when-rebuild-vps") {
    const remoteVpsId = String(
      order.remoteId ||
        order.vpsId ||
        order.info?.["vps-id"] ||
        order.info?.vps_id ||
        ""
    ).trim()
    try {
      if (remoteVpsId) {
        const checkRes: any = await getProviderRebuildOs(order.site, remoteVpsId).catch(() => null)
        const checkList = Array.isArray(checkRes)
          ? checkRes
          : checkRes?.data || checkRes?.metadata?.data || checkRes?.result || []
        if (Array.isArray(checkList) && checkList.length > 0) {
          const list = checkList
            .map((item: any) => ({
              id: String(item.id ?? item.os_id ?? item.name ?? ""),
              name: String(item.name ?? item.title ?? item.id ?? "Hệ điều hành"),
              image: item.image ? String(item.image) : undefined,
            }))
            .filter((item: any) => item.id)
          if (list.length > 0) return { success: true, list }
        }
      }

      const res: any = await getProviderOsList(order.site)
      const rawList = Array.isArray(res) ? res : res?.data || res?.metadata?.data || res?.result || []
      const list = Array.isArray(rawList)
        ? rawList
            .map((item: any) => ({
              id: String(item.id ?? item.os_id ?? item.name ?? ""),
              name: String(item.name ?? item.title ?? item.id ?? "Hệ điều hành"),
              image: item.image ? String(item.image) : undefined,
            }))
            .filter((item: any) => item.id)
        : []
      return { success: true, list }
    } catch {
      const fallbackList = [
        { id: "ubuntu-22.04", name: "Ubuntu 22.04 LTS (64-bit)" },
        { id: "ubuntu-20.04", name: "Ubuntu 20.04 LTS (64-bit)" },
        { id: "debian-12", name: "Debian 12 Bookworm (64-bit)" },
        { id: "debian-11", name: "Debian 11 Bullseye (64-bit)" },
        { id: "almalinux-9", name: "AlmaLinux 9 (64-bit)" },
        { id: "rocky-9", name: "Rocky Linux 9 (64-bit)" },
        { id: "centos-7", name: "CentOS 7 (64-bit)" },
        { id: "windows-2019", name: "Windows Server 2019 Standard" },
        { id: "windows-2022", name: "Windows Server 2022 Standard" },
      ]
      return { success: true, list: fallbackList }
    }
  }

  // Danh sách các chu kỳ gia hạn và giá gốc (không chiết khấu)
  if (action === "renewOptions" || action === "renewal-options") {
    return {
      success: true,
      options: listVpsRenewalOptions(order),
    }
  }

  // Báo giá nâng cấp tài nguyên VPS (CPU, RAM, Disk)
  if (action === "quote-upgrade" || action === "quoteUpgrade") {
    const rawCpu = Math.min(16, Math.max(0, Math.floor(Number(data.cpu || 0))))
    const rawRam = Math.min(16, Math.max(0, Math.floor(Number(data.ram || 0))))
    const rawDisk = Math.min(200, Math.max(0, Math.floor(Number(data.disk || 0))))
    const quote = calculateVpsUpgradeQuote(order, rawCpu, rawRam, rawDisk)
    return {
      success: true,
      quote,
    }
  }

  const remoteId = String(
    order.remoteId ||
      order.vpsId ||
      order.info?.["vps-id"] ||
      order.info?.vps_id ||
      order.serviceId ||
      ""
  ).trim()

  if (action === "vpsDetail" || action === "detail" || action === "sync") {
    if (!remoteId) {
      return {
        success: true,
        detail: order.info || {},
        renewalOptions: listVpsRenewalOptions(order),
      }
    }
    try {
      const live = await getProviderVps(order.site, remoteId)
      if (live && typeof live === "object") {
        const liveData = (live as any).data || (live as any).result || live
        if (liveData && typeof liveData === "object" && !Array.isArray(liveData)) {
          order.info = { ...(order.info || {}), ...liveData }
          await order.save()
          return {
            success: true,
            detail: order.info,
            renewalOptions: listVpsRenewalOptions(order),
          }
        }
      }
    } catch {
      // Giữ nguyên order.info hiện tại
    }
    return {
      success: true,
      detail: order.info || {},
      renewalOptions: listVpsRenewalOptions(order),
    }
  }

  // Chuyển quyền sở hữu VPS (Hỗ trợ action 6/7 khi có email)
  const isTransfer = action === "transfer" || ((action === "6" || action === "7") && Boolean(data.email))
  if (isTransfer) {
    const targetEmail = String(data.email || "").trim().toLowerCase()
    if (!targetEmail) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng nhập email tài khoản nhận VPS" })
    }
    const target = await User.findOne({ email: targetEmail }).select("_id email").lean()
    if (!target) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Tài khoản nhận không tồn tại" })
    }
    if (String(target._id) === String(userId)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể chuyển VPS cho chính bạn" })
    }
    order.userId = target._id
    await order.save()
    return { success: true, message: `Chuyển quyền quản trị VPS sang ${targetEmail} thành công!` }
  }

  // Hủy VPS (Hỗ trợ cancel hoặc action 6/7 khi không có email)
  const isCancel = action === "cancel" || action === "delete" || (!data.email && (action === "6" || action === "7"))
  if (isCancel) {
    if (order.status === "cancelled") {
      return { success: true, alreadyCancelled: true, message: "VPS đã được hủy trước đó", status: order.status }
    }
    if (!remoteId) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "VPS chưa có mã máy chủ từ nhà cung cấp.",
      })
    }
    const response = await vpsAction(order.site, { action: "cancel", remoteId })
    if (!providerSucceeded(response)) {
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message: providerMessage(response, "Nhà cung cấp không thể hủy VPS lúc này"),
      })
    }
    order.status = "cancelled"
    if (!order.info) order.info = {}
    ;(order.info as any)["vps-status"] = "delete_vps"
    ;(order.info as any)["html-vps-status"] = '<span class="text-danger">Đã xóa</span>'
    await order.save()
    return { success: true, message: "Hủy VPS thành công!", status: order.status }
  }

  // Gia hạn VPS (Action 5 / renew / renew-vps)
  const isRenew = action === "5" || action === "renew" || action === "renew-vps"
  if (isRenew) {
    if (order.status === "cancelled") {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "VPS đã bị hủy vĩnh viễn, không thể gia hạn.",
      })
    }
    if (!remoteId) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "VPS chưa có mã máy chủ từ nhà cung cấp.",
      })
    }

    const requestedCycle = String(data.billingcycle || data.billingCycle || data.cycle || "").trim()
    const renewal = resolveVpsRenewalPricing(order, requestedCycle)
    const amount = renewal.amount

    if (amount <= 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Số tiền gia hạn không hợp lệ.",
      })
    }

    let discountAmount = 0
    let couponRes: any = null
    const couponCode = String(data.coupon || data.couponCode || "").trim()
    if (couponCode) {
      const hasAddons = Boolean(order.extraCpu || order.extraRam || order.extraDisk)
      couponRes = await validateCouponForUser(userId, couponCode, amount, "vps", { hasAddons, action: "renewal" })
      discountAmount = couponRes.discountAmount
    }
    const finalAmount = Math.max(0, amount - discountAmount)
    await assertVpsProviderNotBlocked(String(userId))

    // Trừ tiền vào tài khoản của người dùng
    const balance = await deductBalanceAtomic(userId, finalAmount)
    if (!balance) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Số dư tài khoản không đủ để thực hiện gia hạn",
      })
    }
    logBalanceChange({
      userId,
      moneyBefore: balance.moneyBefore,
      moneyAfter: balance.moneyAfter,
      moneyChange: -finalAmount,
      content: `Gia hạn VPS ${order.info?.ip || order.vpsId || remoteId} (${renewal.label}) với số tiền ${finalAmount.toLocaleString("vi-VN")} đ` + (couponRes ? ` (Mã: ${couponRes.code} -${couponRes.discount}%)` : ""),
      module: "vps_renewal",
      orderId: String(order._id),
    })

    let providerApplied = false
    let providerRejected = false
    let response: any
    try {
      response = await renewVps(order.site, remoteId, renewal.providerCycles)
      if (!providerSucceeded(response)) {
        // Provider trả response nghiệp vụ rõ ràng: chưa chấp nhận lệnh gia hạn.
        providerRejected = true
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: providerMessage(response, "Nhà cung cấp từ chối yêu cầu gia hạn"),
        })
      }
      providerApplied = true
    } catch (error) {
      const status = error instanceof ProviderHttpError ? error.providerStatus : null
      const definitiveHttpRejection = status !== null && status >= 400 && status < 500 && ![408, 409, 425].includes(status)
      const safeToRefund = !providerApplied && (providerRejected || definitiveHttpRejection)
      let refundCompleted = false
      if (safeToRefund) {
        try {
          await refundBalance(userId, finalAmount)
          refundCompleted = true
          logBalanceChange({
            userId,
            moneyBefore: balance.moneyAfter,
            moneyAfter: balance.moneyAfter + finalAmount,
            moneyChange: finalAmount,
            content: `Hoàn tiền gia hạn VPS ${order.info?.ip || order.vpsId || remoteId} do nhà cung cấp từ chối rõ ràng`,
            module: "vps_renewal_refund",
            orderId: String(order._id),
          })
        } catch (refundError) {
          logger.error("VPS renewal refund failed; reconciliation required", refundError as Error, { module: "vps-renewal", orderId: String(order._id), amount: finalAmount })
        }
      }
      if (!providerApplied && !refundCompleted) {
        // Network timeout / HTTP 5xx / 408 / 409 không chứng minh provider chưa gia hạn.
        // Giữ nguyên khoản thu để tránh hoàn tiền trong khi VPS đã được gia hạn; API operation
        // được đánh dấu reconciliation_required để admin đối soát trước khi retry.
        logger.error("VPS renewal provider outcome is unknown; refund withheld for reconciliation", error instanceof Error ? error : new Error(String(error)), {
          module: "vps-renewal", orderId: String(order._id), remoteId, amount: finalAmount, providerStatus: status,
        })
      }

      const errMsg = error instanceof Error ? error.message : providerMessage(response || error, "")
      const providerName = String(order.site || "CLOUDNEST")
      const shouldNotifyProviderError = await shouldSendVpsProviderErrorTelegram(String(userId), providerName, errMsg).catch(() => true)
      if (shouldNotifyProviderError) {
        await sendVpsProviderErrorTelegram({
          userId: String(userId),
          action: "Gia hạn VPS",
          provider: providerName,
          errorCode: (response as any)?.error ?? (response as any)?.code ?? status ?? "PROVIDER_ERROR",
          errorMessage: errMsg,
          packageName: order.planName || order.packageId || "Cloud VPS",
          packageId: String(order.packageId ?? ""),
          providerProductId: String(order.productId ?? order.packageId ?? ""),
          billingCycle: renewal.label || String(renewal.providerCycles?.[0] || ""),
          os: order.info?.os || "Windows/Linux",
          addonCpu: order.extraCpu || 0,
          addonRam: order.extraRam || 0,
          addonDisk: order.extraDisk || 0,
          requestBody: { action: "renew", remoteId, providerCycles: renewal.providerCycles },
          responseBody: response || { providerStatus: status, message: errMsg },
          userAmount: finalAmount,
          apiAmount: Number((response as any)?.total || (response as any)?.cost || 0),
        })
      }
      if (isProviderInsufficientBalanceError(errMsg)) {
        const limiter = await recordVpsProviderInsufficientBalance(String(userId))
        if (limiter.newlyBlocked && limiter.blockedUntil) {
          await sendVpsProviderSpamBlockedTelegram({
            userId: String(userId),
            provider: providerName,
            failureCount: limiter.failures,
            maxAttempts: limiter.maxAttempts,
            blockSeconds: limiter.blockSeconds,
            blockedUntil: limiter.blockedUntil,
            errorMessage: errMsg,
          })
        }

        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Bạn chưa được cấp quyền mua vps vui lòng liên hệ admin",
        })
      }

      if (refundCompleted && (providerRejected || definitiveHttpRejection)) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: errMsg, cause: { outcomeKnown: true } })
      }
      if (error instanceof TRPCError) throw error
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message: providerDiagnosticMessage(error, "Lỗi kết nối khi gia hạn tại nhà cung cấp"),
      })
    }

    // Đồng bộ lại thông tin VPS từ nhà cung cấp sau gia hạn
    try {
      const live = await getProviderVps(order.site, remoteId)
      if (live && typeof live === "object") {
        const liveData = (live as any).data || (live as any).result || live
        if (liveData && typeof liveData === "object" && !Array.isArray(liveData)) {
          order.info = { ...(order.info || {}), ...liveData }
        }
      }
    } catch {
      // Bỏ qua lỗi sync phụ
    }

    // Tính toán ngày hết hạn mới
    const currentDueDateStr = order.info?.next_due || order.info?.next_due_date
    const currentDueTime = currentDueDateStr ? new Date(currentDueDateStr).getTime() : 0
    const baseTime = currentDueTime && currentDueTime > Date.now() ? currentDueTime : Date.now()
    const newDueTime = baseTime + renewal.days * 24 * 60 * 60 * 1000
    const newDueDate = new Date(newDueTime)

    const dd = String(newDueDate.getDate()).padStart(2, "0")
    const mm = String(newDueDate.getMonth() + 1).padStart(2, "0")
    const yyyy = newDueDate.getFullYear()
    const formattedDate = `${dd}-${mm}-${yyyy}`
    const isoDate = `${yyyy}-${mm}-${dd}`

    if (!order.info) order.info = {}
    order.info.next_due_date = formattedDate
    order.info.next_due = isoDate
    order.info["billing-cycle"] = renewal.label
    order.info["day-left"] = `Còn lại ${Math.max(0, Math.ceil((newDueTime - Date.now()) / (24 * 60 * 60 * 1000)))} ngày`
    order.info["vps-status"] = "running"
    order.info["html-vps-status"] = '<span class="text-success">Đang hoạt động</span>'

    order.status = "active"
    order.billingCycle = renewal.cycle
    order.billingCycleDay = renewal.days
    order.totalPrice = Number(order.totalPrice || 0) + finalAmount
    order.notified = 0
    order.notificationExpired = 0
    order.notificationDelete = 0

    await order.save()

    if (couponRes) {
      await commitCouponUsage(couponRes.couponId, userId, String(order._id)).catch(() => {})
    }

    void notifyRenewVps({
      userId: order.userId,
      orderId: order.orderId || String(order._id),
      packageName: order.info?.["text-config"] || order.packageName || "VPS",
      billingCycle: renewal.label,
      total: finalAmount,
    })

    return {
      success: true,
      message: `Gia hạn VPS thành công thêm ${renewal.label}! Đã trừ ${finalAmount.toLocaleString("vi-VN")} đ vào tài khoản.`,
      detail: order.info,
      amount: finalAmount,
      cycle: renewal.cycle,
      expiresAt: formattedDate,
    }
  }

  if (!remoteId) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "VPS chưa có mã máy chủ từ nhà cung cấp (chờ kích hoạt).",
    })
  }

  let providerAction = action
  const osId = data.osId ? String(data.osId) : data.os ? String(data.os) : undefined
  const cpu = data.cpu !== undefined ? Number(data.cpu) : undefined
  const ram = data.ram !== undefined ? Number(data.ram) : undefined
  const disk = data.disk !== undefined ? Number(data.disk) : undefined
  let actionLabel = "Thao tác VPS"

  if (action === "1" || action === "start" || action === "on") {
    providerAction = "on"
    actionLabel = "Khởi động VPS"
  } else if (action === "2" || action === "stop" || action === "off") {
    providerAction = "off"
    actionLabel = "Tắt VPS"
  } else if (action === "3" || action === "restart" || action === "reboot") {
    providerAction = "restart"
    actionLabel = "Khởi động lại VPS"
  } else if (action === "4" || action === "rebuild" || action === "reinstall" || action === "confirm-rebuild-vps") {
    providerAction = "confirm-rebuild-vps"
    actionLabel = "Cài lại hệ điều hành VPS"
    if (!osId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng chọn hệ điều hành cần cài đặt" })
    }
  } else if (action === "10" || action === "upgrade" || action === "addon-vps") {
    if (order.status === "cancelled") {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "VPS đã bị hủy vĩnh viễn, không thể nâng cấp tài nguyên.",
      })
    }
    const rawCpu = Math.min(16, Math.max(0, Math.floor(Number(data.cpu || 0))))
    const rawRam = Math.min(16, Math.max(0, Math.floor(Number(data.ram || 0))))
    const rawDisk = Math.min(200, Math.max(0, Math.floor(Number(data.disk || 0))))
    const quote = calculateVpsUpgradeQuote(order, rawCpu, rawRam, rawDisk)
    const amountToPay = quote.amountToPay

    // Apply the same provider-failure lock to purchases, renewals and upgrades.
    await assertVpsProviderNotBlocked(String(userId))

    // 1. Trừ tiền an toàn từ số dư khách hàng
    const balance = await deductBalanceAtomic(userId, amountToPay)
    if (!balance) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Số dư tài khoản không đủ để nâng cấp VPS",
      })
    }
    logBalanceChange({
      userId,
      moneyBefore: balance.moneyBefore,
      moneyAfter: balance.moneyAfter,
      moneyChange: -amountToPay,
      content: `Nâng cấp cấu hình VPS ${order.info?.ip || order.vpsId || remoteId}: +${rawCpu} vCPU, +${rawRam}GB RAM, +${quote.diskGb}GB Disk`,
      module: "vps_upgrade",
      orderId: String(order._id),
    })

    // 2. Gửi lệnh tới nhà cung cấp
    let providerApplied = false
    let providerRejected = false
    let response: any
    try {
      response = await upgradeVps(order.site || "CLOUDNEST", remoteId, rawCpu, rawRam, quote.diskGb)
      if (!providerSucceeded(response)) {
        providerRejected = true
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: providerMessage(response, "Nhà cung cấp từ chối yêu cầu nâng cấp VPS"),
        })
      }
      providerApplied = true
    } catch (error) {
      const status = error instanceof ProviderHttpError ? error.providerStatus : null
      const definitiveHttpRejection = status !== null && status >= 400 && status < 500 && ![408, 409, 425].includes(status)
      const safeToRefund = !providerApplied && (providerRejected || definitiveHttpRejection)
      let refundCompleted = false
      if (safeToRefund) {
        try {
          await refundBalance(userId, amountToPay)
          refundCompleted = true
          logBalanceChange({
            userId,
            moneyBefore: balance.moneyAfter,
            moneyAfter: balance.moneyAfter + amountToPay,
            moneyChange: amountToPay,
            content: `Hoàn tiền nâng cấp VPS ${order.info?.ip || order.vpsId || remoteId} do nhà cung cấp từ chối rõ ràng`,
            module: "vps_upgrade_refund",
            orderId: String(order._id),
          })
        } catch (refundError) {
          logger.error("VPS upgrade refund failed; reconciliation required", refundError as Error, { module: "vps-upgrade", orderId: String(order._id), amount: amountToPay })
        }
      }
      if (!providerApplied && !refundCompleted) {
        logger.error("VPS upgrade provider outcome is unknown; refund withheld for reconciliation", error instanceof Error ? error : new Error(String(error)), {
          module: "vps-upgrade", orderId: String(order._id), remoteId, amount: amountToPay, providerStatus: status,
        })
      }

      const errMsg = error instanceof Error ? error.message : providerMessage(response || error, "")
      const providerName = String(order.site || "CLOUDNEST")
      const shouldNotifyProviderError = await shouldSendVpsProviderErrorTelegram(String(userId), providerName, errMsg).catch(() => true)
      if (shouldNotifyProviderError) {
        await sendVpsProviderErrorTelegram({
          userId: String(userId),
          action: "Nâng cấp cấu hình VPS",
          provider: providerName,
          errorCode: (response as any)?.error ?? (response as any)?.code ?? status ?? "PROVIDER_ERROR",
          errorMessage: errMsg,
          packageName: order.planName || order.packageId || "Cloud VPS",
          packageId: String(order.packageId ?? ""),
          providerProductId: String(order.productId ?? order.packageId ?? ""),
          billingCycle: order.billingCycle || "1 Tháng",
          os: order.info?.os || "Windows/Linux",
          addonCpu: rawCpu,
          addonRam: rawRam,
          addonDisk: quote.diskGb,
          requestBody: { action: "upgrade", remoteId, cpu: rawCpu, ram: rawRam, disk: quote.diskGb },
          responseBody: response || { providerStatus: status, message: errMsg },
          userAmount: amountToPay,
          apiAmount: Number((response as any)?.total || (response as any)?.cost || 0),
        })
      }
      if (isProviderInsufficientBalanceError(errMsg)) {
        const limiter = await recordVpsProviderInsufficientBalance(String(userId))
        if (limiter.newlyBlocked && limiter.blockedUntil) {
          await sendVpsProviderSpamBlockedTelegram({
            userId: String(userId),
            provider: providerName,
            failureCount: limiter.failures,
            maxAttempts: limiter.maxAttempts,
            blockSeconds: limiter.blockSeconds,
            blockedUntil: limiter.blockedUntil,
            errorMessage: errMsg,
          })
        }

        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Bạn chưa được cấp quyền mua vps vui lòng liên hệ admin",
        })
      }

      if (refundCompleted && (providerRejected || definitiveHttpRejection)) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: errMsg, cause: { outcomeKnown: true } })
      }
      if (error instanceof TRPCError) throw error
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message: (error as any)?.message || "Không thể kết nối đến nhà cung cấp để nâng cấp cấu hình",
      })
    }

    // 3. Cập nhật thông tin cục bộ
    if (order.info) {
      const curCpu = Number((order.info as any).cpu || 0)
      const curRam = Number((order.info as any).ram || 0)
      const curDisk = Number((order.info as any).disk || 0)
      if (rawCpu > 0) (order.info as any).cpu = curCpu + rawCpu
      if (rawRam > 0) (order.info as any).ram = curRam + rawRam
      if (quote.diskGb > 0) (order.info as any).disk = curDisk + quote.diskGb

      const curAddonCpu = Number((order.info as any).addonCpu || 0)
      const curAddonRam = Number((order.info as any).addonRam || 0)
      const curAddonDisk = Number((order.info as any).addonDisk || 0)
      ;(order.info as any).addonCpu = curAddonCpu + rawCpu
      ;(order.info as any).addonRam = curAddonRam + rawRam
      ;(order.info as any).addonDisk = curAddonDisk + quote.diskGb
    }
    order.totalPrice = (Number(order.totalPrice) || 0) + amountToPay
    order.updatedAt = new Date()
    await order.save()

    // 4. Bắn thông báo đa kênh
    void notifyUpgradeVps({
      userId,
      packageName: order.name || order.vpsId || "Cloud VPS",
      total: amountToPay,
      orderId: String(order._id),
      cpu: rawCpu,
      ram: rawRam,
      disk: quote.diskGb,
    }).catch(() => {})

    return {
      success: true,
      message: `Nâng cấp cấu hình thành công! Đã bổ sung +${rawCpu} vCPU, +${rawRam}GB RAM, +${quote.diskGb}GB Disk vào máy chủ.`,
      quote,
    }
  }

  // Power actions are queued instead of holding the tRPC HTTP request open while
  // CloudNest responds. This avoids reverse-proxy 502/504 for long provider calls.
  // The browser supplies a stable requestId so a retried HTTP request cannot enqueue
  // the same power command twice.
  if (providerAction === "on" || providerAction === "off" || providerAction === "restart") {
    const requestId = String(data.requestId ?? "").trim()
    if (!requestId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Thiếu mã yêu cầu thao tác VPS. Vui lòng tải lại trang và thử lại." })
    }
    let job: any
    try {
      job = await enqueueVpsPowerAction({
        orderId: order._id,
        userId,
        provider: String(order.site || "CLOUDNEST").toUpperCase(),
        remoteId,
        action: providerAction,
        requestId,
      })
    } catch (error: any) {
      throw new TRPCError({
        code: "CONFLICT",
        message: error?.message || "Không thể ghi nhận yêu cầu thao tác VPS",
      })
    }

    const acceptedMessage = providerAction === "on"
      ? "Đã tiếp nhận yêu cầu khởi động VPS. Hệ thống đang gửi lệnh tới nhà cung cấp; trạng thái sẽ được xác nhận tự động."
      : providerAction === "off"
        ? "Đã tiếp nhận yêu cầu tắt VPS. Hệ thống đang gửi lệnh tới nhà cung cấp; trạng thái sẽ được xác nhận tự động."
        : "Đã tiếp nhận yêu cầu khởi động lại VPS. Hệ thống đang gửi lệnh tới nhà cung cấp; trạng thái sẽ được xác nhận tự động."

    return {
      success: true,
      accepted: true,
      operationId: String(job._id),
      status: String(job.status),
      message: job.status === "completed" ? (job.message || acceptedMessage) : acceptedMessage,
    }
  }

  const input: VpsActionInput = {
    remoteId,
    action: providerAction,
    osId,
    cpu,
    ram,
    disk,
  }

  const providerSite = String(order.site || "CLOUDNEST").toUpperCase()
  let response: any
  try {
    response = await vpsAction(providerSite, input)
  } catch (error) {
    if (error instanceof ProviderHttpError) {
      logger.warn("VPS provider action returned an HTTP/HTML error", {
        module: "vps-action",
        provider: providerSite,
        action: providerAction,
        orderId: String(order._id),
        providerStatus: error.providerStatus,
      })
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message: providerDiagnosticMessage(error, "Không thể gửi thao tác đến nhà cung cấp VPS"),
      })
    }
    throw error
  }
  if (!providerSucceeded(response)) {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: providerMessage(response, "Nhà cung cấp không thực hiện được thao tác"),
    })
  }

  // Cập nhật trạng thái local
  if (providerAction === "on") {
    // Starting a provider resource must not silently restore an expired paid term.
    if (!subscriptionExpired) order.status = "active"
    if (order.info) {
      ;(order.info as any)["vps-status"] = "running"
      ;(order.info as any)["html-vps-status"] = '<span class="text-success">Đang hoạt động</span>'
    }
  } else if (providerAction === "off") {
    if (order.info) {
      ;(order.info as any)["vps-status"] = "off"
      ;(order.info as any)["html-vps-status"] = '<span class="text-secondary">Đã tắt</span>'
    }
  } else if (providerAction === "confirm-rebuild-vps" && osId) {
    if (order.info) (order.info as any)["os"] = osId
  }

  await order.save()

  return { success: true, message: `${actionLabel} thành công!` }
}

import { createHash } from "crypto"
import { TRPCError } from "@trpc/server"
import mongoose, { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { logger } from "@/lib/logger"
import { LegacyVpsAddon } from "@/models/legacy-vps.model"
import { VpsOrder, type VpsSite } from "@/models/service-order.model"
import { User } from "@/models/user.model"
import { reserveBalanceAtomic, consumeBalanceReservationAtomic, releaseBalanceReservationAtomic, logBalanceChange, } from "@/services/balance.service"
import { enqueueVpsProvision } from "@/services/vps-provision.service"
import { recordProvisioningRecovery } from "@/services/provisioning-recovery.service"
import { isProviderProvisioningEnabled } from "@/lib/service-commerce-flags"
import { resolveVpsOs, CLOUDNEST_VPS_PLANS, BILLING_CYCLE_LABELS } from "@/lib/vps-catalog"
import { validateCouponForUser, commitCouponUsage } from "@/services/coupon.service"
import { notifyOrderVps } from "@/services/notify.service"
import { creditAffiliateCommission } from "@/services/affiliate.service"
import { cycleDays } from "@/lib/vps-renewal"
import { assertVpsProviderNotBlocked, recordVpsProviderInsufficientBalance, sendVpsProviderErrorTelegram,
  sendVpsProviderSpamBlockedTelegram, shouldSendVpsProviderErrorTelegram, } from "@/lib/vps-insufficient-balance"
import { createProviderVps, ProviderHttpError, providerSucceeded, providerMessage, providerVpsInfo, billingCycleRejected, getProviderVps,
  getProviderBillingCycles, resolveProviderBillingCycleCandidates, } from "@/services/providers/vps-agency.client"
export type CreateVpsOrderInput = {
  packageId: string
  site: VpsSite
  billingCycle: string
  os: string
  cpu: number
  ram: number
  disk: number
  quantity?: number
  coupon?: string
  idempotencyKey: string
}
export type CreateVpsOrderResult = {
  orderId: string
  type: "vps"
  status: "active" | "pending"
  amount: number
  currency: "VND"
  balance: number
  idempotent: boolean
  provisioning: {
    enabled: boolean
    state: "active" | "queued" | "reconciliation_required"
  }
  message: string
}
function fingerprint(input: Omit<CreateVpsOrderInput, "idempotencyKey">) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex")
}
function asPositiveInteger(value: number, field: string) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `${field} không hợp lệ` })
  }
  return value
}
function providerRemoteId(response: any): string | null {
  const candidates = [
    response?.data?.[0]?.["vps-id"],
    response?.data?.[0]?.vps_id,
    response?.data?.[0]?.id,
    response?.["list-service"]?.[0]?.["vps-id"],
    response?.["list-service"]?.[0]?.vps_id,
    response?.["vps-id"],
    response?.vps_id,
    response?.remoteId,
    response?.vpsId,
    response?.data?.["vps-id"],
    response?.data?.vps_id,
    response?.data?.remoteId,
    response?.data?.vpsId,
    response?.data?.id,
    response?.id,
  ]
  const found = candidates.find((value) => value !== undefined && value !== null && String(value).trim())
  return found === undefined ? null : String(found).trim()
}
export function isProviderInsufficientBalanceError(message: string): boolean {
  if (!message || typeof message !== "string")
    return false
return /số\s*dư[^\n]{0,120}(?:không\s*đủ|không\s*đủ\s*để|hết)|(?:đại\s*lý|agency)[^\n]{0,120}(?:số\s*dư|không\s*đủ|hết\s*tiền)|hết\s*tiền|không\s*đủ\s*tiền|insufficient[^\n]{0,80}(?:balance|credit|fund)|not\s*enough\s*(?:balance|credit|money)/i.test(message)
}
function serialize(order: any, balance: number, idempotent: boolean): CreateVpsOrderResult {
  const provisioningEnabled = isProviderProvisioningEnabled()
  const isActive = order.status === "active" || order.provisioningState === "active"
  const needsReconciliation = order.provisioningState === "reconciliation_required"
  const fundsReserved = order.paymentStatus === "reserved" || order.paymentStatus === "reservation_pending"
  return {
    orderId: String(order._id),
    type: "vps",
    status: isActive ? "active" : "pending",
    amount: Number(order.totalPrice),
    currency: "VND",
    balance,
    idempotent,
    provisioning: {
      enabled: provisioningEnabled,
      state: isActive ? "active" : needsReconciliation ? "reconciliation_required" : "queued",
    },
    message: isActive
      ? "Tạo VPS thành công!"
      : needsReconciliation
        ? "Nhà cung cấp chưa xác nhận kết quả. Số dư đang được giữ tạm để đối soát; chưa ghi nợ tài khoản. Không gửi yêu cầu mới với Idempotency-Key khác."
        : provisioningEnabled
          ? fundsReserved
            ? "Đơn VPS đang được khởi tạo. Số dư được giữ tạm và chỉ ghi nợ khi nhà cung cấp xác nhận tạo VPS thành công."
            : "Đơn VPS đang được xử lý tại nhà cung cấp."
          : "Đơn VPS đang chờ bật khởi tạo tại nhà cung cấp; số dư được giữ tạm, chưa ghi nợ.",
  }
}
async function consumeVpsPurchaseReservation(input: {
  userId: Types.ObjectId | string
  orderId: string
  amount: number
  packageName: string
  quantity: number
}) {
  const consumed = await consumeBalanceReservationAtomic(input.userId, input.amount, input.orderId)
  if (!consumed)
    return null
await VpsOrder.updateMany({ $or: [{ _id: input.orderId }, { "info.purchaseRootOrderId": input.orderId }] }, { $set: { paymentStatus: "paid", "info.balanceReservationStatus": "consumed" } })
  if (!consumed.idempotent && input.amount > 0) {
    logBalanceChange({
      userId: input.userId,
      moneyBefore: consumed.moneyBefore,
      moneyAfter: consumed.moneyAfter,
      moneyChange: -input.amount,
      content: `Thanh toán mua VPS (${input.quantity} gói): ${input.packageName}`,
      module: "vps-order",
      orderId: input.orderId,
    })
  }
  return consumed
}
/**
 * Creates and processes a VPS order.
 * If provider provisioning is enabled, directly provisions with provider API.
 * Intercepts out-of-money/insufficient balance errors with "Bạn chưa được cấp quyền mua vps vui lòng liên hệ admin".
 */
export async function createVpsOrder(userId: Types.ObjectId | string, input: CreateVpsOrderInput): Promise<CreateVpsOrderResult> {
  await connectDB()
  await assertVpsProviderNotBlocked(String(userId))
  const packageId = input.packageId.trim()
  const billingCycle = input.billingCycle.trim()
  const os = input.os.trim()
  if (!packageId || !billingCycle || !os) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Thiếu thông tin cấu hình VPS" })
  }
  const cpu = asPositiveInteger(input.cpu, "CPU")
  const ram = asPositiveInteger(input.ram, "RAM")
  const disk = asPositiveInteger(input.disk, "Dung lượng đĩa")
  const quantity = Math.min(50, Math.max(1, Number(input.quantity) || 1))
  const intent = {
    packageId,
    site: input.site,
    billingCycle,
    os,
    cpu,
    ram,
    disk,
    quantity,
    coupon: input.coupon?.trim() || undefined,
  }
  const requestFingerprint = fingerprint(intent)
  const prior = await VpsOrder.findOne({ userId, idempotencyKey: input.idempotencyKey })
    .select("+requestFingerprint")
  if (prior) {
    if (prior.requestFingerprint !== requestFingerprint) {
      throw new TRPCError({ code: "CONFLICT", message: "Mã chống trùng đã được dùng cho một đơn khác" })
    }
    if (prior.status === "failed" || prior.paymentStatus === "not_charged") {
      const priorError = String((prior.info as any)?.providerError || (prior.info as any)?.failureReason || "Yêu cầu VPS trước đó đã thất bại")
      throw new TRPCError({ code: "BAD_REQUEST", message: `${priorError}. Vui lòng tạo yêu cầu mới với Idempotency-Key mới.` })
    }
if (["reserved", "reservation_pending"].includes(String(prior.paymentStatus)) && prior.provisioningState === "active" && Number((prior.info as any)?.balanceReservationAmount || 0) > 0) {
      const recoveredPayment = await consumeVpsPurchaseReservation({
        userId,
        orderId: String(prior._id),
        amount: Number((prior.info as Record<string, unknown> | null)?.balanceReservationAmount || 0),
        packageName: String((prior.info as Record<string, unknown> | null)?.packageName || (prior.info as Record<string, unknown> | null)?.product_name || "VPS"),
        quantity: Number((prior.info as Record<string, unknown> | null)?.quantity || 1),
      })
      if (!recoveredPayment) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "VPS đã được tạo nhưng chưa thể hoàn tất ghi nhận thanh toán. Đơn đang chờ đối soát." })
      }
      prior.paymentStatus = "paid"
    }
    const user = await User.findById(userId).select("money reservedMoney").lean() as any
    return serialize(prior, Math.max(0, Number(user?.money ?? 0) - Number(user?.reservedMoney ?? 0)), true)
  }
  // Do not allow a second identical purchase with a different Idempotency-Key
  // while the first provider request is queued or its outcome is ambiguous.
  const unresolvedSameIntent = await VpsOrder.findOne({
    userId,
    requestFingerprint,
    status: "pending",
    paymentStatus: { $in: ["reservation_pending", "reserved"] },
    provisioningState: { $in: ["queued", "reconciliation_required"] },
  }).select("+requestFingerprint")
  if (unresolvedSameIntent) {
    const user = await User.findById(userId).select("money reservedMoney").lean() as any
    return serialize(unresolvedSameIntent, Math.max(0, Number(user?.money ?? 0) - Number(user?.reservedMoney ?? 0)), true)
  }
  let pkgName = ""
  let calculatedAmount = 0
  let hasAddons = false
  let extraCpu = 0
  let extraRam = 0
  let extraDisk = 0
  let providerProductId: string | number | undefined
  const normalizedRam = ram >= 512 ? Math.round(ram / 1024) : ram
  const resolvedOs = resolveVpsOs(os)
  // 1. Prioritize finding the real plan from MongoDB vpsplans
  const numPkgId = Number(packageId)
  const orClauses: any[] = [
    { legacyId: String(packageId) },
    { providerProductId: String(packageId) },
    { slug: String(packageId) },
    { "metadata.product_id": isNaN(numPkgId) ? packageId : numPkgId },
  ]
  if (!isNaN(numPkgId)) {
    orClauses.push({ package_id: numPkgId })
  }
  let vpsPlanDoc: any = null
  if (Types.ObjectId.isValid(packageId)) {
    vpsPlanDoc = await mongoose.connection.collection("vpsplans").findOne({ _id: new Types.ObjectId(packageId) })
  }
  if (!vpsPlanDoc) {
    vpsPlanDoc = await mongoose.connection.collection("vpsplans").findOne({ $or: orClauses })
  }
  if (!vpsPlanDoc) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy gói VPS khả dụng trong hệ thống" })
  }
  if (vpsPlanDoc) {
    pkgName = vpsPlanDoc.name || `VPS ${packageId}`
    providerProductId = vpsPlanDoc.metadata?.product_id || vpsPlanDoc.providerProductId
    const baseCpu = Number(vpsPlanDoc.cpuCores) || 1
    const baseRam = vpsPlanDoc.ramMb ? Math.round(vpsPlanDoc.ramMb / 1024) : 1
    const baseDisk = Number(vpsPlanDoc.storageGb) || 20
    extraCpu = Math.max(0, cpu - baseCpu)
    extraRam = Math.max(0, normalizedRam - baseRam)
    extraDisk = Math.max(0, disk - baseDisk)
    hasAddons = extraCpu > 0 || extraRam > 0 || extraDisk > 0
    const months = BILLING_CYCLE_LABELS[billingCycle]?.months || 1
    const cycleAlt = billingCycle === "semiannually" ? "semi_annually" : billingCycle === "semi_annually" ? "semiannually" : billingCycle
    // Calculate base price using DB plan price
    let basePrice: number
    const customCycle = vpsPlanDoc.metadata?.price?.[billingCycle]?.amount ?? vpsPlanDoc.metadata?.price?.[cycleAlt]?.amount
    if (customCycle) {
      basePrice = Number(customCycle)
    }
    else {
      const sourceCycle = vpsPlanDoc.metadata?.pricing?.[billingCycle]?.amount ?? vpsPlanDoc.metadata?.pricing?.[cycleAlt]?.amount
      const ratio = (vpsPlanDoc.sourcePrice && vpsPlanDoc.sourcePrice > 0 && vpsPlanDoc.price)
        ? (Number(vpsPlanDoc.price) / Number(vpsPlanDoc.sourcePrice))
        : 1
      if (sourceCycle) {
        basePrice = Math.round(Number(sourceCycle) * ratio)
      }
      else {
        basePrice = Math.round(Number(vpsPlanDoc.price || 60000) * months)
      }
    }
    let addonTotal = 0
    if (hasAddons) {
      const site = String(vpsPlanDoc.providerSite || vpsPlanDoc.metadata?.site || input.site || "CLOUDNEST").toUpperCase()
      const [cpuAddon, ramAddon, diskAddon] = await Promise.all([
        LegacyVpsAddon.findOne({ site, typeAddon: "addon_cpu" }).lean(),
        LegacyVpsAddon.findOne({ site, typeAddon: "addon_ram" }).lean(),
        LegacyVpsAddon.findOne({ site, typeAddon: "addon_disk" }).lean(),
      ])
      const cpuUnit = Number(cpuAddon?.price ?? 40000)
      const ramUnit = Number(ramAddon?.price ?? 35000)
      const diskUnit = Number(diskAddon?.price ?? 25000)
      const diskChunks = extraDisk >= 10 ? Math.floor(extraDisk / 10) : extraDisk
      addonTotal = (extraCpu * cpuUnit + extraRam * ramUnit + diskChunks * diskUnit) * months
    }
    calculatedAmount = basePrice + addonTotal
  }
  if (!Number.isSafeInteger(calculatedAmount) || calculatedAmount <= 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Giá gói VPS chưa hợp lệ" })
  }
  const totalCalculatedAmount = calculatedAmount * quantity
  let discountAmount = 0
  let appliedCouponId: string | undefined
  if (input.coupon && input.coupon.trim()) {
    try {
      const couponRes = await validateCouponForUser(userId, input.coupon.trim(), totalCalculatedAmount, "vps", { hasAddons, action: "new" })
      discountAmount = couponRes.discountAmount
      appliedCouponId = couponRes.couponId
    }
    catch (err: any) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: err.message || "Mã giảm giá không hợp lệ",
      })
    }
  }
  const finalTotal = Math.max(0, totalCalculatedAmount - discountAmount)
  const buyer = await User.findById(userId).select("money reservedMoney").lean() as any
  const currentBalance = Number(buyer?.money ?? 0)
  const availableBalance = currentBalance - Number(buyer?.reservedMoney ?? 0)
  if (!buyer || availableBalance < finalTotal) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Số dư ví không đủ để thanh toán, vui lòng nạp thêm tiền",
    })
  }
  const provisioningEnabled = isProviderProvisioningEnabled()
  let pendingProviderOrder: any = null
  // Persist an idempotency anchor BEFORE calling the provider. If the network
  // times out after the provider created the VM, a retry must not create it again.
  if (provisioningEnabled) {
    try {
      pendingProviderOrder = await VpsOrder.create({
        userId,
        vpsId: packageId,
        remoteId: null,
        site: input.site,
        billingCycle,
        billingCycleDay: cycleDays(billingCycle),
        status: "pending",
        price: calculatedAmount,
        cost: 0,
        totalPrice: finalTotal,
        totalCost: 0,
        paymentStatus: "reservation_pending",
        provisioningState: "reconciliation_required",
        info: {
          packageName: pkgName,
          providerProductId: providerProductId !== undefined ? String(providerProductId) : undefined,
          product_id: packageId,
          product_name: pkgName,
          os: resolvedOs.osId,
          osName: resolvedOs.osName,
          selected_os: resolvedOs.osId,
          cpu,
          ram: normalizedRam,
          disk,
          addonCpu: extraCpu,
          addonRam: extraRam,
          addonDisk: extraDisk,
          legacyId: packageId,
          coupon: input.coupon?.trim() || null,
          couponId: appliedCouponId || null,
          discountAmount,
          quantity,
          providerOutcome: "request_pending",
          balanceReservationAmount: finalTotal,
        },
        idempotencyKey: input.idempotencyKey,
        requestFingerprint,
      })
    }
    catch (reservationError: any) {
      if (reservationError?.code === 11000) {
        const existing = await VpsOrder.findOne({ userId, idempotencyKey: input.idempotencyKey }).select("+requestFingerprint")
        if (existing) {
          if (existing.requestFingerprint !== requestFingerprint) {
            throw new TRPCError({ code: "CONFLICT", message: "Idempotency-Key đã được dùng cho một yêu cầu VPS có payload khác" })
          }
          const user = await User.findById(userId).select("money reservedMoney").lean() as any
          return serialize(existing, Math.max(0, Number(user?.money ?? 0) - Number(user?.reservedMoney ?? 0)), true)
        }
      }
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể ghi nhận yêu cầu VPS trước khi gọi nhà cung cấp" })
    }
    const held = await reserveBalanceAtomic(userId, finalTotal, String(pendingProviderOrder._id))
    if (!held) {
      pendingProviderOrder.status = "failed"
      pendingProviderOrder.paymentStatus = "not_charged"
      pendingProviderOrder.provisioningState = "failed"
      pendingProviderOrder.info = {
        ...(pendingProviderOrder.info || {}),
        providerOutcome: "not_called_insufficient_customer_balance",
        failureReason: "Số dư khả dụng không đủ để giữ cho yêu cầu VPS",
        balanceReservationStatus: "not_created",
        failedAt: new Date().toISOString(),
      }
      await pendingProviderOrder.save()
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Số dư khả dụng không đủ để giữ cho yêu cầu VPS. Vui lòng kiểm tra số dư và thử lại bằng Idempotency-Key mới.",
      })
    }
    pendingProviderOrder.paymentStatus = "reserved"
    pendingProviderOrder.info = {
      ...(pendingProviderOrder.info || {}),
      balanceReservationStatus: "reserved",
      balanceReservedAt: new Date().toISOString(),
      purchaseRootOrderId: String(pendingProviderOrder._id),
    }
    try {
      await pendingProviderOrder.save()
    }
    catch (saveError) {
      let released = false
      try {
        released = Boolean(await releaseBalanceReservationAtomic(userId, finalTotal, String(pendingProviderOrder._id)))
      }
      catch (releaseError) {
        logger.error("Unable to release VPS hold after persisting reservation state failed", releaseError as Error, {
          module: "vps-order",
          userId: String(userId),
          orderId: String(pendingProviderOrder._id),
          amount: finalTotal,
        })
      }
      await VpsOrder.updateOne({ _id: pendingProviderOrder._id }, {
        $set: {
          status: "failed",
          provisioningState: "failed",
          paymentStatus: released ? "not_charged" : "release_pending",
          "info.providerOutcome": "provider_not_called_reservation_persist_failed",
          "info.balanceReservationStatus": released ? "released" : "release_pending",
          "info.failureReason": "Không thể lưu trạng thái giữ số dư; chưa gọi nhà cung cấp",
          "info.failedAt": new Date().toISOString(),
        }
      }).catch(() => undefined)
      logger.error("VPS reservation saved to wallet but order state persistence failed before provider call", saveError as Error, {
        module: "vps-order",
        userId: String(userId),
        orderId: String(pendingProviderOrder._id),
        released,
      })
throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể ghi nhận khoản giữ số dư cho đơn VPS. Nhà cung cấp chưa được gọi; vui lòng kiểm tra lại đơn hàng." })
    }
  }
  if (provisioningEnabled) {
    const requestStartedAt = new Date().toISOString()
    let markedRequestStarted: any = null
    let requestMarkerError: unknown = null
    try {
markedRequestStarted = await VpsOrder.updateOne({ _id: pendingProviderOrder._id, provisioningState: "reconciliation_required", paymentStatus: "reserved" }, { $set: { "info.providerOutcome": "request_started", "info.providerRequestAt": requestStartedAt } })
    }
    catch (error) {
      requestMarkerError = error
    }
    if (!markedRequestStarted || markedRequestStarted.matchedCount !== 1) {
      let released = false
      try {
        released = Boolean(await releaseBalanceReservationAtomic(userId, finalTotal, String(pendingProviderOrder._id)))
      }
      catch (releaseError) {
        logger.error("Unable to release VPS hold before provider request marker was persisted", releaseError as Error, {
          module: "vps-order",
          userId: String(userId),
          orderId: String(pendingProviderOrder._id),
        })
      }
      await VpsOrder.updateOne({ _id: pendingProviderOrder._id }, {
        $set: {
          status: "failed",
          provisioningState: "failed",
          paymentStatus: released ? "not_charged" : "release_pending",
          "info.providerOutcome": "provider_not_called_request_marker_failed",
          "info.balanceReservationStatus": released ? "released" : "release_pending",
          "info.failedAt": new Date().toISOString(),
        }
      }).catch(() => undefined)
throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể xác nhận trạng thái yêu cầu VPS trước khi gọi nhà cung cấp. Nhà cung cấp chưa được gọi." })
    }
    const targetProductId = String(providerProductId || packageId)
    const preferred = billingCycle
    let selectedCycle = preferred
    let cycleCandidates = [preferred]
    let providerResponse: any = null
    try {
      for (let index = 0; index < cycleCandidates.length; index += 1) {
        selectedCycle = cycleCandidates[index]
        providerResponse = await createProviderVps(String(input.site), {
          productId: targetProductId,
          billingCycle: selectedCycle,
          os: resolvedOs.osId,
          cpu: extraCpu,
          ram: extraRam,
          disk: extraDisk,
          quantity,
        })
        if (providerSucceeded(providerResponse))
          break
        if (!billingCycleRejected(providerResponse)) {
          throw new Error(providerMessage(providerResponse, "Không thể khởi tạo VPS từ nhà cung cấp"))
        }
        if (index === 0) {
          try {
            const cycles = await getProviderBillingCycles(String(input.site))
            cycleCandidates = resolveProviderBillingCycleCandidates(String(input.site), preferred, cycles)
          }
          catch { }
        }
      }
      if (!providerSucceeded(providerResponse)) {
        throw new Error(providerMessage(providerResponse, "Không thể khởi tạo VPS từ nhà cung cấp"))
      }
    }
    catch (error: any) {
      const providerErrorMessage = error instanceof Error
        ? error.message
        : providerMessage(error, "")
      const outcomeIsUnknown = (error instanceof TRPCError && error.code === "BAD_GATEWAY") ||
        (error instanceof ProviderHttpError && (error.providerStatus >= 500 || [408, 409, 425].includes(error.providerStatus)))
      // Report all provider API failures, not only insufficient-agency-balance
      // errors. The persisted fingerprint throttle prevents the admin chat from
      // being flooded by the same upstream error on repeated purchase attempts.
      const providerErrorCode = (providerResponse as any)?.error ??
        (providerResponse as any)?.code ??
        (error instanceof ProviderHttpError ? error.providerStatus : error instanceof TRPCError ? error.code : "PROVIDER_ERROR")
      const providerRequestBody = {
        "product-id": /^\d+$/.test(String(targetProductId)) ? Number(targetProductId) : targetProductId,
        "billing-cycle": selectedCycle,
        os: /^\d+$/.test(String(resolvedOs.osId)) ? Number(resolvedOs.osId) : resolvedOs.osId,
        quantity,
        "addon-cpu": extraCpu,
        "addon-ram": extraRam,
        "addon-disk": extraDisk,
      }
const shouldNotifyProviderError = await shouldSendVpsProviderErrorTelegram(String(userId), String(input.site || "CLOUDNEST"), providerErrorMessage).catch(() => true)
      if (shouldNotifyProviderError) {
        await sendVpsProviderErrorTelegram({
          userId: String(userId),
          action: "Mua VPS",
          provider: String(input.site || "CLOUDNEST"),
          errorCode: providerErrorCode,
          errorMessage: providerErrorMessage,
          packageName: pkgName || `VPS (#${packageId})`,
          packageId: String(packageId),
          providerProductId: String(targetProductId),
          billingCycle: String(selectedCycle || billingCycle),
          os: resolvedOs?.osName || resolvedOs?.osId || String(input.os),
          addonCpu: extraCpu,
          addonRam: extraRam,
          addonDisk: extraDisk,
          requestBody: providerRequestBody,
          responseBody: providerResponse ?? {
            httpStatus: error instanceof ProviderHttpError ? error.providerStatus : undefined,
            errorCode: error instanceof TRPCError ? error.code : undefined,
            message: providerErrorMessage,
          },
          userAmount: finalTotal,
          apiAmount: Number((providerResponse as any)?.total || (providerResponse as any)?.cost || 0),
        })
      }
      // A timeout / 5xx does not prove that the provider rejected the create
      // request. Keep the reservation and idempotency anchor for reconciliation.
      if (outcomeIsUnknown && pendingProviderOrder) {
        pendingProviderOrder.provisioningState = "reconciliation_required"
        pendingProviderOrder.status = "pending"
        pendingProviderOrder.info = {
          ...(pendingProviderOrder.info || {}),
          providerOutcome: "unknown",
          balanceReservationStatus: "reserved",
          providerError: String(providerErrorMessage || "Unknown provider outcome").slice(0, 500),
          providerErrorCode: String(providerErrorCode ?? "PROVIDER_ERROR").slice(0, 100),
          providerHttpStatus: error instanceof ProviderHttpError ? error.providerStatus : undefined,
          providerRequest: providerRequestBody,
          providerResponseSummary: {
            error: (providerResponse as any)?.error,
            code: (providerResponse as any)?.code,
            message: (providerResponse as any)?.message,
            status: (providerResponse as any)?.status,
            metadataResult: (providerResponse as any)?.metadata?.result,
          },
          providerRequestAt: new Date().toISOString(),
        }
        await pendingProviderOrder.save().catch((saveError: any) => {
          logger.error("Unable to persist ambiguous VPS provider outcome", saveError as Error, {
            module: "vps-order",
            userId: String(userId),
            idempotencyKey: input.idempotencyKey,
          })
        })
        logger.warn("VPS provider outcome is unknown; balance reservation retained for reconciliation", {
          module: "vps-order",
          userId: String(userId),
          orderId: String(pendingProviderOrder._id),
          site: String(input.site),
          idempotencyKey: input.idempotencyKey,
        })
        throw new TRPCError({
          code: "BAD_GATEWAY",
message: `Nhà cung cấp chưa xác nhận kết quả. Số dư đang được giữ tạm (chưa ghi nợ) để đối soát. Đơn ${String(pendingProviderOrder._id)}; vui lòng không tạo yêu cầu mới cho cùng VPS.`,
        })
      }
      // Provider rejection is confirmed: release the hold, do not create a
      // refund/credit transaction, and keep a failed order row for auditing.
      let reservationReleased = false
      try {
        const released = pendingProviderOrder
          ? await releaseBalanceReservationAtomic(userId, finalTotal, String(pendingProviderOrder._id))
          : null
        reservationReleased = Boolean(released)
      }
      catch (releaseError) {
        logger.error("Unable to release VPS balance reservation after provider rejection", releaseError as Error, {
          module: "vps-order",
          userId: String(userId),
          orderId: String(pendingProviderOrder?._id || ""),
          amount: finalTotal,
        })
      }
      if (pendingProviderOrder) {
        pendingProviderOrder.status = "failed"
        pendingProviderOrder.provisioningState = "failed"
        pendingProviderOrder.paymentStatus = reservationReleased ? "not_charged" : "release_pending"
        pendingProviderOrder.info = {
          ...(pendingProviderOrder.info || {}),
          providerOutcome: "rejected",
          providerError: String(providerErrorMessage || "Provider rejected request").slice(0, 500),
          providerErrorCode: String(providerErrorCode ?? "PROVIDER_ERROR").slice(0, 100),
          providerHttpStatus: error instanceof ProviderHttpError ? error.providerStatus : undefined,
          providerRequest: providerRequestBody,
          providerResponseSummary: {
            error: (providerResponse as any)?.error,
            code: (providerResponse as any)?.code,
            message: (providerResponse as any)?.message,
            status: (providerResponse as any)?.status,
            metadataResult: (providerResponse as any)?.metadata?.result,
          },
          balanceReservationStatus: reservationReleased ? "released" : "release_pending",
          failedAt: new Date().toISOString(),
        }
        await pendingProviderOrder.save().catch((saveError: any) => {
          logger.error("Unable to persist failed VPS order after provider rejection", saveError as Error, {
            module: "vps-order",
            userId: String(userId),
            orderId: String(pendingProviderOrder._id),
          })
        })
      }
      logger.warn("VPS provider rejected purchase; no debit/refund transaction was created", {
        module: "vps-order",
        userId: String(userId),
        orderId: String(pendingProviderOrder?._id || ""),
        provider: String(input.site || "CLOUDNEST"),
        amount: finalTotal,
        reservationReleased,
      })
      // Intercept out-of-money / insufficient provider balance errors.
      if (isProviderInsufficientBalanceError(providerErrorMessage)) {
        const limiter = await recordVpsProviderInsufficientBalance(String(userId))
        if (limiter.newlyBlocked && limiter.blockedUntil) {
          await sendVpsProviderSpamBlockedTelegram({
            userId: String(userId),
            provider: String(input.site || "CLOUDNEST"),
            failureCount: limiter.failures,
            maxAttempts: limiter.maxAttempts,
            blockSeconds: limiter.blockSeconds,
            blockedUntil: limiter.blockedUntil,
            errorMessage: providerErrorMessage,
          })
        }
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Bạn chưa được cấp quyền mua vps vui lòng liên hệ admin",
        })
      }
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: providerErrorMessage || "Không thể khởi tạo VPS từ nhà cung cấp",
      })
    }
    // Provider succeeded! Save order as active
    const remoteId = providerRemoteId(providerResponse)
    if (!remoteId) {
      pendingProviderOrder.status = "pending"
      pendingProviderOrder.provisioningState = "reconciliation_required"
      pendingProviderOrder.paymentStatus = "reserved"
      pendingProviderOrder.info = {
        ...(pendingProviderOrder.info || {}),
        providerOutcome: "accepted_missing_remote_id",
        balanceReservationStatus: "reserved",
        providerError: "Provider accepted request but did not return a VPS identifier",
      }
      await pendingProviderOrder.save()
      throw new TRPCError({
        code: "BAD_GATEWAY",
message: `Nhà cung cấp có phản hồi thành công nhưng thiếu mã VPS. Số dư đang được giữ tạm (chưa ghi nợ) để đối soát. Mã đơn ${String(pendingProviderOrder._id)}.`,
      })
    }
    const remoteInfo = (providerVpsInfo(providerResponse) || {}) as Record<string, unknown>
    const dayText = String(remoteInfo["day-left"] || "")
    const billingDays = Number(dayText.replace(/\D/g, "")) || cycleDays(billingCycle)
    const providerCost = Number((providerResponse as Record<string, unknown>).total ||
      (providerResponse as Record<string, unknown>).cost ||
      0)
    let fullDetails = remoteInfo
    if (remoteId && (!remoteInfo.ip && !remoteInfo.ip_address)) {
      try {
        const fetched = await getProviderVps(String(input.site), remoteId)
        if (fetched && typeof fetched === "object") {
          fullDetails = { ...remoteInfo, ...fetched }
        }
      }
      catch { }
    }
    const ip = String(fullDetails.ip || fullDetails.ip_address || "")
    const password = String(fullDetails.password || fullDetails.root_password || "")
    const vpsDataList: any[] = Array.isArray(providerResponse?.data) && providerResponse.data.length > 0
      ? providerResponse.data
      : [{
        ...fullDetails,
        "vps-id": remoteId,
        ip,
        password,
      }]
    const unitPrice = calculatedAmount
    const unitCost = Math.round(providerCost / vpsDataList.length)
    const unitTotalPrice = Math.round(finalTotal / vpsDataList.length)
    const unitTotalCost = unitCost
    const unitDiscount = Math.round(discountAmount / vpsDataList.length)
    let order: any
    const createdOrderIds: string[] = []
    try {
      for (let i = 0; i < vpsDataList.length; i++) {
        const item = vpsDataList[i]
        const curRemoteId = String(item["vps-id"] || item.vps_id || item.id || remoteId || "").trim()
        const curIp = String(item.ip || item.ip_address || ip || "").trim()
        const curPass = String(item.password || item.root_password || password || "").trim()
        const curIdempKey = i === 0 ? input.idempotencyKey : `${input.idempotencyKey}-${i}`
        const orderFields = {
          userId,
          vpsId: packageId,
          remoteId: curRemoteId ? String(curRemoteId) : null,
          site: input.site,
          billingCycle: selectedCycle,
          billingCycleDay: billingDays,
          info: {
            ...fullDetails,
            ...item,
            packageName: pkgName,
            providerProductId: targetProductId,
            product_id: packageId,
            product_name: pkgName,
            os: resolvedOs.osId,
            osName: resolvedOs.osName,
            selected_os: resolvedOs.osId,
            cpu,
            ram: normalizedRam,
            disk,
            addonCpu: extraCpu,
            addonRam: extraRam,
            addonDisk: extraDisk,
            legacyId: packageId,
            coupon: input.coupon?.trim() || null,
            couponId: appliedCouponId || null,
            discountAmount: unitDiscount,
            quantity,
            balanceReservationAmount: finalTotal,
            balanceReservationStatus: "reserved",
            purchaseRootOrderId: String(pendingProviderOrder._id),
            ip: curIp,
            password: curPass,
          },
          status: String(item["vps-status"] || item.vps_status || item.status || "").toLowerCase() === "progressing" ? "pending" : "active",
          price: unitPrice,
          cost: unitCost,
          totalPrice: unitTotalPrice,
          totalCost: unitTotalCost,
          paymentStatus: "reserved" as const,
provisioningState: String(item["vps-status"] || item.vps_status || item.status || "").toLowerCase() === "progressing" ? "queued" as const : "active" as const,
          idempotencyKey: curIdempKey,
          requestFingerprint: i === 0 ? requestFingerprint : `${requestFingerprint}-${i}`,
        }
        let curOrder: any
        if (i === 0 && pendingProviderOrder) {
          pendingProviderOrder.set(orderFields)
          curOrder = await pendingProviderOrder.save()
        }
        else {
          curOrder = await VpsOrder.create(orderFields)
        }
        if (!order)
          order = curOrder
        createdOrderIds.push(String(curOrder._id))
      }
    }
    catch (dbErr: any) {
      if (dbErr?.code === 11000) {
        const existing = await VpsOrder.findOne({ userId, idempotencyKey: input.idempotencyKey }).select("+requestFingerprint")
        if (existing?.requestFingerprint === requestFingerprint) {
          const user = await User.findById(userId).select("money reservedMoney").lean() as any
          return serialize(existing, Math.max(0, Number(user?.money ?? currentBalance) - Number(user?.reservedMoney ?? 0)), true)
        }
      }
      logger.error("VPS was created at provider but DB insert failed", dbErr as Error, {
        module: "vps-order",
        userId: String(userId),
        remoteId,
      })
      const knownRemoteIds = vpsDataList
        .map((item: any) => String(item?.["vps-id"] || item?.vps_id || item?.id || remoteId || "").trim())
        .filter(Boolean)
      await Promise.all(knownRemoteIds.map((knownRemoteId: string, index: number) => recordProvisioningRecovery({
        kind: "vps",
        userId: String(userId),
        provider: String(input.site),
        remoteId: knownRemoteId,
        status: "provider_created_db_pending",
        payload: {
          orderId: String(pendingProviderOrder?._id || ""),
          vpsId: packageId,
          billingCycle: selectedCycle,
          billingCycleDay: billingDays,
          price: calculatedAmount,
          totalPrice: unitTotalPrice,
          info: { ...fullDetails, ...(vpsDataList[index] || {}) },
        },
        lastError: dbErr instanceof Error ? dbErr.message : String(dbErr),
      })))
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "VPS đã được tạo nhưng có lỗi lưu đơn hàng. Vui lòng liên hệ hỗ trợ kèm mã VPS: " + (remoteId || ""),
      })
    }
    let debit: {
      moneyBefore: number
      moneyAfter: number
    } | null = null
    try {
      debit = await consumeVpsPurchaseReservation({
        userId,
        orderId: String(pendingProviderOrder._id),
        amount: finalTotal,
        packageName: pkgName || `VPS (#${packageId})`,
        quantity,
      })
    }
    catch (paymentError) {
      logger.error("VPS was created but its reserved payment could not be committed", paymentError as Error, {
        module: "vps-order",
        userId: String(userId),
        orderId: String(pendingProviderOrder._id),
        remoteId,
        amount: finalTotal,
      })
    }
    if (!debit) {
      await pendingProviderOrder.updateOne({
        $set: {
          status: "pending",
          provisioningState: "reconciliation_required",
          paymentStatus: "reserved",
          "info.providerOutcome": "provider_created_payment_pending",
          "info.balanceReservationStatus": "reserved",
          "info.remoteId": remoteId,
        },
      }).catch(() => undefined)
      await recordProvisioningRecovery({
        kind: "vps",
        userId: String(userId),
        provider: String(input.site),
        remoteId,
        status: "provider_created_db_pending",
        payload: {
          orderId: String(pendingProviderOrder._id),
          amount: finalTotal,
          idempotencyKey: input.idempotencyKey,
          balanceReservationId: String(pendingProviderOrder._id),
          createdOrderIds,
        },
        lastError: "Provider created VPS but reserved balance could not be consumed",
      })
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
message: `VPS ${remoteId} đã được tạo nhưng thanh toán đang chờ đối soát. Số dư chưa được ghi nợ hoàn tất; vui lòng liên hệ hỗ trợ với mã đơn ${String(pendingProviderOrder._id)}.`,
      })
    }
    if (order) {
      order.paymentStatus = "paid"
      order.info = { ...(order.info || {}), balanceReservationStatus: "consumed" }
    }
    if (appliedCouponId) {
      commitCouponUsage(appliedCouponId, userId, String(order._id)).catch(() => { })
    }
    void creditAffiliateCommission({
      payerUserId: userId,
      amount: finalTotal,
      sourceTransId: String(order._id),
      sourceLabel: `mua VPS (${pkgName || packageId})`,
    }).catch(() => { })
    void notifyOrderVps({
      userId,
      packageName: pkgName,
      billingCycle: selectedCycle,
      cpu,
      ram: normalizedRam,
      disk,
      os: resolvedOs.osName,
      total: finalTotal,
    })
    return serialize(order, debit.moneyAfter, false)
  }
  // Queue mode (live provider is not enabled yet): keep the funds reserved,
  // not debited, until the worker receives a confirmed provider success.
  try {
    let order: any
    const createdOrderIds: string[] = []
    const unitPrice = calculatedAmount
    const unitTotalPrice = Math.round(finalTotal / quantity)
    const unitDiscount = Math.round(discountAmount / quantity)
    for (let i = 0; i < quantity; i++) {
      const curIdempKey = i === 0 ? input.idempotencyKey : `${input.idempotencyKey}-${i}`
      const curOrder = await VpsOrder.create({
        userId,
        vpsId: packageId,
        remoteId: null,
        site: input.site,
        billingCycle,
        billingCycleDay: cycleDays(billingCycle),
        info: {
          packageName: pkgName,
          providerProductId: providerProductId !== undefined ? String(providerProductId) : undefined,
          product_id: packageId,
          product_name: pkgName,
          os: resolvedOs.osId,
          osName: resolvedOs.osName,
          selected_os: resolvedOs.osId,
          cpu,
          ram: normalizedRam,
          disk,
          addonCpu: extraCpu,
          addonRam: extraRam,
          addonDisk: extraDisk,
          legacyId: packageId,
          coupon: input.coupon?.trim() || null,
          couponId: appliedCouponId || null,
          discountAmount: unitDiscount,
          quantity,
          balanceReservationAmount: finalTotal,
          balanceReservationStatus: "reservation_pending",
        },
        status: "pending",
        price: unitPrice,
        cost: 0,
        totalPrice: unitTotalPrice,
        totalCost: 0,
        paymentStatus: "reservation_pending",
        provisioningState: "queued",
        idempotencyKey: curIdempKey,
        requestFingerprint: i === 0 ? requestFingerprint : `${requestFingerprint}-${i}`,
      })
      if (!order)
        order = curOrder
      createdOrderIds.push(String(curOrder._id))
    }
    const rootOrderId = String(order._id)
    const held = await reserveBalanceAtomic(userId, finalTotal, rootOrderId)
    if (!held) {
      await VpsOrder.updateMany({ _id: { $in: createdOrderIds } }, {
        $set: {
          status: "failed",
          paymentStatus: "not_charged",
          provisioningState: "failed",
          "info.providerOutcome": "not_called_insufficient_customer_balance",
          "info.failureReason": "Số dư khả dụng không đủ để giữ cho yêu cầu VPS",
          "info.balanceReservationStatus": "not_created",
          "info.failedAt": new Date().toISOString(),
        },
      })
      throw new TRPCError({ code: "BAD_REQUEST", message: "Số dư khả dụng không đủ để giữ cho yêu cầu VPS" })
    }
    await VpsOrder.updateMany({ _id: { $in: createdOrderIds } }, {
      $set: {
        paymentStatus: "reserved",
        "info.balanceReservationStatus": "reserved",
        "info.purchaseRootOrderId": rootOrderId,
        "info.balanceReservedAt": new Date().toISOString(),
      },
    })
    order.paymentStatus = "reserved"
    order.info = {
      ...(order.info || {}),
      balanceReservationStatus: "reserved",
      purchaseRootOrderId: rootOrderId,
      balanceReservedAt: new Date().toISOString(),
    }
    try {
      await enqueueVpsProvision(order._id)
    }
    catch {
      // The durable queued order is reconciled by the worker on its next scan.
    }
    void notifyOrderVps({
      userId,
      packageName: pkgName,
      billingCycle,
      cpu,
      ram: normalizedRam,
      disk,
      os: resolvedOs.osName,
      total: finalTotal,
    })
    return serialize(order, held.availableAfter, false)
  }
  catch (error: any) {
    if (error?.code === 11000) {
      const existing = await VpsOrder.findOne({ userId, idempotencyKey: input.idempotencyKey }).select("+requestFingerprint")
      if (existing?.requestFingerprint === requestFingerprint) {
        const user = await User.findById(userId).select("money reservedMoney").lean() as any
        return serialize(existing, Math.max(0, Number(user?.money ?? currentBalance) - Number(user?.reservedMoney ?? 0)), true)
      }
    }
    if (error instanceof TRPCError)
      throw error
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Không thể xác nhận đơn VPS. Yêu cầu chưa bị ghi nợ; vui lòng kiểm tra trạng thái đơn trước khi thử lại.",
    })
  }
}

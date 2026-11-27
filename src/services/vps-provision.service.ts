import mongoose, { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { VpsOrder } from "@/models/service-order.model"
import { LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { VpsProvisionJob } from "@/models/vps-provision-job.model"
import { ProvisioningRecovery } from "@/models/provisioning-recovery.model"
import { logger } from "@/lib/logger"
import { isProviderProvisioningEnabled } from "@/lib/service-commerce-flags"
import { getVpsPlanById, resolveVpsOs } from "@/lib/vps-catalog"
import { billingCycleRejected, createProviderVps, getProviderBillingCycles, getProviderVps, normalizeBillingCycle,
  providerDiagnosticMessage, providerMessage, providerSucceeded, resolveProviderBillingCycleCandidates, } from "@/services/providers/vps-agency.client"
import { recordProvisioningRecovery } from "@/services/provisioning-recovery.service"
import { dispatchApiWebhookEvent } from "@/services/api-webhook.service"
import { consumeBalanceReservationAtomic, releaseBalanceReservationAtomic, logBalanceChange, } from "@/services/balance.service"
import { commitCouponUsage } from "@/services/coupon.service"
import { creditAffiliateCommission } from "@/services/affiliate.service"
import { ProviderHttpError } from "@/services/providers/vps-agency.client"
import { sendVpsProviderErrorTelegram, shouldSendVpsProviderErrorTelegram, } from "@/lib/vps-insufficient-balance"
const LEASE_MS = 240000
const MAX_ATTEMPTS = 3
export async function enqueueVpsProvision(orderId: Types.ObjectId | string): Promise<void> {
  await connectDB()
  await VpsProvisionJob.updateOne({ orderId }, { $setOnInsert: { orderId, status: "pending", runAfter: new Date() } }, { upsert: true })
}
export async function reconcileVpsProvisionQueue(): Promise<number> {
  await connectDB()
  // Retry releasing holds for orders whose provider rejection was confirmed,
  // but whose wallet release previously failed due to a transient DB error.
  const releasePending = await VpsOrder.find({
    $or: [
      { status: "failed", paymentStatus: "release_pending" },
      { status: "pending", paymentStatus: { $in: ["reserved", "reservation_pending"] }, "info.providerOutcome": "request_pending" },
    ],
  })
    .select("_id userId totalPrice info")
    .limit(100)
    .lean()
  for (const order of releasePending as any[]) {
    const info = (order.info || {}) as Record<string, any>
    const amount = Number(info.balanceReservationAmount || order.totalPrice || 0)
    const rootOrderId = String(info.purchaseRootOrderId || order._id)
    if (!Number.isSafeInteger(amount) || amount < 0)
      continue
    try {
      const released = await releaseBalanceReservationAtomic(String(order.userId), amount, rootOrderId)
      if (released) {
        await VpsOrder.updateMany({ $or: [{ _id: rootOrderId }, { "info.purchaseRootOrderId": rootOrderId }] }, {
          $set: {
            status: "failed",
            provisioningState: "failed",
            paymentStatus: "not_charged",
            "info.balanceReservationStatus": "released",
            ...(info.providerOutcome === "request_pending"
              ? { "info.providerOutcome": "provider_not_called_released" }
              : {}),
          }
        })
      }
    }
    catch (error) {
      logger.error("Unable to retry release of a rejected VPS purchase hold", error as Error, {
        module: "vps-provision",
        orderId: String(order._id),
        reservationId: rootOrderId,
      })
    }
  }
  const orders = await VpsOrder.find({ provisioningState: "queued", status: "pending" }).select("_id").limit(100).lean()
  for (const order of orders)
    await enqueueVpsProvision(order._id)
  const blocked = await ProvisioningRecovery.countDocuments({ kind: "vps", status: "provider_created_db_pending" })
  if (blocked)
    logger.warn("VPS recoveries require manual reconciliation", { module: "vps-provision", count: blocked })
  return orders.length + releasePending.length
}
export async function reclaimVpsProvisionJobs(now = new Date()): Promise<number> {
  await connectDB()
  const result = await VpsProvisionJob.updateMany({ status: "running", leaseUntil: { $lt: now } }, {
    $set: {
      status: "retry",
      runAfter: now, leaseUntil: null, workerId: null, error: "Worker lease expired"
    }
  })
  return result.modifiedCount
}
export async function claimVpsProvisionJob(workerId: string): Promise<any | null> {
  const now = new Date()
  return VpsProvisionJob.findOneAndUpdate({
    status: { $in: ["pending", "retry"] },
    runAfter: { $lte: now },
    $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }],
}, { $set: { status: "running", leaseUntil: new Date(now.getTime() + LEASE_MS), workerId, startedAt: now }, $inc: { attempt: 1 } },
    { sort: { runAfter: 1, createdAt: 1 }, new: true }).lean()
}
async function failJob(jobId: string, workerId: string, error: string) {
  const job = await VpsProvisionJob.findOne({ _id: jobId }).select("attempt orderId").lean()
  const terminal = (job?.attempt ?? 0) >= MAX_ATTEMPTS
  await VpsProvisionJob.updateOne({ _id: jobId, workerId, status: "running" }, terminal
    ? { $set: { status: "failed", error: error.slice(0, 2000), leaseUntil: null, workerId: null } }
    : { $set: { status: "retry", error: error.slice(0, 2000), runAfter: new Date(Date.now() + 60000), leaseUntil: null, workerId: null } })
  if (terminal && job?.orderId) {
    await VpsOrder.updateOne({ _id: job.orderId, provisioningState: "queued" }, { $set: { provisioningState: "failed", status: "failed" } })
  }
}
function packageFeature(pkg: any, key: string, fallback: unknown = undefined): unknown {
  const value = pkg?.features?.[key]
  return value === undefined || value === null || value === "" ? fallback : value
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
function providerInfo(response: any, details: any, cycle: string) {
  const value = details?.data ?? details?.vps ?? details
  return { providerResponse: response, providerInfo: value, billingCycle: cycle }
}
async function finalizeQueuedVpsPayment(order: any): Promise<boolean> {
  if (!["reserved", "reservation_pending"].includes(String(order.paymentStatus)))
    return order.paymentStatus === "paid"
  const info = (order.info || {}) as Record<string, any>
  const rootOrderId = String(info.purchaseRootOrderId || order._id)
  const amount = Number(info.balanceReservationAmount || order.totalPrice || 0)
  if (!Number.isSafeInteger(amount) || amount < 0)
    return false
  const consumed = await consumeBalanceReservationAtomic(order.userId, amount, rootOrderId)
  if (!consumed)
    return false
await VpsOrder.updateMany({ $or: [{ _id: rootOrderId }, { "info.purchaseRootOrderId": rootOrderId }] },
    { $set: { paymentStatus: "paid", "info.balanceReservationStatus": "consumed" } })
  if (!consumed.idempotent && amount > 0) {
    logBalanceChange({
      userId: String(order.userId),
      moneyBefore: consumed.moneyBefore,
      moneyAfter: consumed.moneyAfter,
      moneyChange: -amount,
      content: `Thanh toán mua VPS: ${String(info.packageName || info.product_name || order.vpsId || "VPS")}`,
      module: "vps-order",
      orderId: rootOrderId,
    })
    if (info.couponId) {
      void commitCouponUsage(String(info.couponId), order.userId, rootOrderId).catch(() => { })
    }
    void creditAffiliateCommission({
      payerUserId: order.userId,
      amount,
      sourceTransId: rootOrderId,
      sourceLabel: `mua VPS (${String(info.packageName || info.product_name || order.vpsId || "VPS")})`,
    }).catch(() => { })
  }
  order.paymentStatus = "paid"
  order.info = { ...info, balanceReservationStatus: "consumed", purchaseRootOrderId: rootOrderId }
  return true
}
export async function processVpsProvisionJob(job: any, workerId: string): Promise<void> {
  const jobId = String(job._id)
  const order = await VpsOrder.findById(job.orderId)
  if (!order || order.provisioningState === "active") {
    if (order?.provisioningState === "active") {
      if (["reserved", "reservation_pending"].includes(String(order.paymentStatus))) {
        const paymentFinalized = await finalizeQueuedVpsPayment(order)
        if (!paymentFinalized) {
          order.status = "pending"
          order.provisioningState = "reconciliation_required"
          order.info = { ...(order.info || {}), providerOutcome: "provider_created_payment_pending", balanceReservationStatus: "reserved" }
          await order.save().catch(() => undefined)
await VpsProvisionJob.updateOne({ _id: jobId, workerId }, { $set: { status: "failed", error: "Provider VPS exists but reserved balance could not be consumed", leaseUntil: null, workerId: null } })
          return
        }
      }
      const infoValue: any = order.info || {}
      try {
        await dispatchApiWebhookEvent({
          userId: String(order.userId),
          eventId: `vps_created_${String(order._id)}`,
          eventType: "vps.created",
data: { orderId: String(order._id), remoteId: String(order.remoteId || order.vpsId || ""), site: order.site, status: "active", billingCycle: order.billingCycle, ip: infoValue.ip || infoValue.ip_address || null },
        })
      }
      catch (error) {
        await failJob(jobId, workerId, error instanceof Error ? error.message : "Unable to queue vps.created webhook")
        return
      }
    }
    await VpsProvisionJob.updateOne({ _id: jobId, workerId }, { $set: { status: "done", leaseUntil: null, workerId: null } })
    return
  }
  const persistedProviderOutcome = String((order.info as any)?.providerOutcome || "")
  if (order.provisioningState === "reconciliation_required" &&
    ["request_started", "unknown", "accepted_missing_remote_id", "provider_created_payment_pending"].includes(persistedProviderOutcome)) {
    // A previous worker may have exited after submitting the request. Never
    // issue the create-order call again automatically; the provider may already
    // have created the VPS and only its response was lost.
await VpsProvisionJob.updateOne({ _id: jobId, workerId }, { $set: { status: "failed", lastStep: "manual_reconciliation_required", error: "Provider outcome is ambiguous; automatic create retry suppressed", leaseUntil: null, workerId: null } })
    return
  }
  if (!isProviderProvisioningEnabled()) {
await VpsProvisionJob.updateOne({ _id: jobId, workerId }, { $set: { status: "retry", runAfter: new Date(Date.now() + 60000), lastStep: "guarded", leaseUntil: null, workerId: null } })
    return
  }
  const providerAttempt: {
    productId?: string
    selectedCycle?: string
    os?: string
    addonCpu?: number
    addonRam?: number
    addonDisk?: number
    response?: unknown
  } = {}
  let providerRequestStarted = false
  try {
    const info = (order.info ?? {}) as Record<string, any>
    const catalogPlan = getVpsPlanById(order.vpsId) || (info.legacyId ? getVpsPlanById(info.legacyId) : null)
    let productId = info.providerProductId || catalogPlan?.providerProductId
    if (!productId) {
      const numVpsId = Number(order.vpsId)
      const orClauses: any[] = [
        { legacyId: String(order.vpsId) },
        { providerProductId: String(order.vpsId) },
        { "metadata.product_id": isNaN(numVpsId) ? order.vpsId : numVpsId },
      ]
      if (!isNaN(numVpsId)) {
        orClauses.push({ package_id: numVpsId })
      }
      const vpsPlanDoc: any = Types.ObjectId.isValid(order.vpsId)
        ? await mongoose.connection.collection("vpsplans").findOne({ _id: new Types.ObjectId(order.vpsId) })
        : await mongoose.connection.collection("vpsplans").findOne({ $or: orClauses })
      productId = vpsPlanDoc?.metadata?.product_id || vpsPlanDoc?.providerProductId
    }
    if (!productId) {
      const vpsQuery = Types.ObjectId.isValid(order.vpsId)
        ? { $or: [{ _id: new Types.ObjectId(order.vpsId) }, { legacyId: order.vpsId }], active: true }
        : { legacyId: order.vpsId, active: true }
      const pkg = await LegacyHostingPackage.findOne(vpsQuery).lean() as any
      productId = packageFeature(pkg, "providerProductId", packageFeature(pkg, "productId", order.vpsId))
    }
    productId = String(productId || order.vpsId).trim()
    const resolvedOs = resolveVpsOs(info.os)
    const os = resolvedOs.osId
    let addonCpu = 0
    let addonRam = 0
    let addonDisk = 0
    if (info.addonCpu !== undefined || info.addonRam !== undefined || info.addonDisk !== undefined) {
      addonCpu = Math.max(0, Number(info.addonCpu) || 0)
      addonRam = Math.max(0, Number(info.addonRam) || 0)
      addonDisk = Math.max(0, Number(info.addonDisk) || 0)
    }
    else {
      const baseCpu = catalogPlan?.cpu ?? 1
      const baseRam = catalogPlan?.ram ?? 1
      const baseDisk = catalogPlan?.disk ?? 20
      addonCpu = Math.max(0, Number(info.cpu ?? 1) - baseCpu)
      addonRam = Math.max(0, (Number(info.ram ?? 1) >= 512 ? Math.round(Number(info.ram) / 1024) : Number(info.ram ?? 1)) - baseRam)
      addonDisk = Math.max(0, Number(info.disk ?? 20) - baseDisk)
    }
    if (!productId || !os) {
      throw new Error("Missing or invalid VPS provider mapping")
    }
    providerAttempt.productId = productId
    providerAttempt.os = String(os)
    providerAttempt.addonCpu = addonCpu
    providerAttempt.addonRam = addonRam
    providerAttempt.addonDisk = addonDisk
    const preferred = normalizeBillingCycle(order.billingCycle)
    let cycleCandidates = [preferred]
    let response: any = null
    let selectedCycle = preferred
    for (let index = 0; index < cycleCandidates.length; index += 1) {
      selectedCycle = cycleCandidates[index]
      providerAttempt.selectedCycle = selectedCycle
      const requestStartedAt = new Date().toISOString()
const markedRequestStarted = await VpsOrder.updateOne({ _id: order._id, provisioningState: "queued", remoteId: null }, { $set: { provisioningState: "reconciliation_required", "info.providerOutcome": "request_started", "info.providerRequestAt": requestStartedAt } })
      if (markedRequestStarted.matchedCount !== 1) {
        throw new Error("VPS order is no longer queued; provider request was not sent")
      }
      order.provisioningState = "reconciliation_required"
      order.info = { ...info, providerOutcome: "request_started", providerRequestAt: requestStartedAt }
      providerRequestStarted = true
      response = await createProviderVps(String(order.site), {
        productId,
        billingCycle: selectedCycle,
        os,
        cpu: addonCpu,
        ram: addonRam,
        disk: addonDisk,
      })
      providerAttempt.response = response
      if (providerSucceeded(response))
        break
      if (!billingCycleRejected(response))
        throw new Error(providerMessage(response, "Nhà cung cấp từ chối tạo VPS"))
      if (index === 0) {
        const cycles = await getProviderBillingCycles(String(order.site))
        cycleCandidates = resolveProviderBillingCycleCandidates(String(order.site), preferred, cycles)
      }
    }
    if (!providerSucceeded(response))
      throw new Error(providerMessage(response, "Nhà cung cấp từ chối tạo VPS"))
    const remoteId = providerRemoteId(response)
    if (!remoteId)
      throw new Error("Provider response did not include a VPS identifier")
    let details: any = null
    try {
      details = await getProviderVps(String(order.site), remoteId)
    }
    catch (error) {
logger.warn("VPS details lookup failed after create", { module: "vps-provision", orderId: String(order._id), error: providerDiagnosticMessage(error, "lookup failed") })
    }
    try {
const result = await VpsOrder.updateOne({ _id: order._id, provisioningState: "reconciliation_required", remoteId: null }, { $set: { remoteId, info: { ...info, ...providerInfo(response, details, selectedCycle) }, billingCycle: selectedCycle, status: "active", provisioningState: "active" } })
      if (result.matchedCount !== 1)
        throw new Error("Order was no longer in a persistable state")
    }
    catch (persistError) {
      const message = persistError instanceof Error ? persistError.message : String(persistError)
await recordProvisioningRecovery({ kind: "vps", userId: String(order.userId), provider: String(order.site), remoteId, status: "provider_created_db_pending", payload: { orderId: String(order._id), response, details, billingCycle: selectedCycle }, lastError: message })
await VpsProvisionJob.updateOne({ _id: jobId, workerId, status: "running" }, { $set: { status: "failed", lastStep: "provider_created_db_pending", error: "Provider VPS created; manual DB reconciliation required", leaseUntil: null, workerId: null } })
      return
    }
    // Provider success is the point at which the reserved amount becomes a
    // real wallet debit. A failed commit is an accounting reconciliation, not
    // a reason to release the reservation or retry VPS creation.
    order.remoteId = remoteId
    order.status = "active"
    order.provisioningState = "active"
    order.billingCycle = selectedCycle
    order.info = { ...info, ...providerInfo(response, details, selectedCycle) }
    const paymentFinalized = await finalizeQueuedVpsPayment(order)
    if (!paymentFinalized) {
      order.status = "pending"
      order.provisioningState = "reconciliation_required"
      order.paymentStatus = "reserved"
      order.info = {
        ...(order.info || {}),
        providerOutcome: "provider_created_payment_pending",
        balanceReservationStatus: "reserved",
        providerRemoteId: remoteId,
      }
      await order.save().catch(() => undefined)
      await recordProvisioningRecovery({
        kind: "vps",
        userId: String(order.userId),
        provider: String(order.site),
        remoteId,
        status: "provider_created_db_pending",
        payload: { orderId: String(order._id), balanceReservationId: String(order._id), amount: Number(info.balanceReservationAmount || order.totalPrice) },
        lastError: "Provider created VPS but reserved balance could not be consumed",
      })
await VpsProvisionJob.updateOne({ _id: jobId, workerId, status: "running" }, { $set: { status: "failed", lastStep: "payment_reconciliation_required", error: "Provider VPS created; reserved payment requires reconciliation", leaseUntil: null, workerId: null } })
      return
    }
    await order.save()
    await dispatchApiWebhookEvent({
      userId: String(order.userId),
      eventId: `vps_created_${String(order._id)}`,
      eventType: "vps.created",
      data: { orderId: String(order._id), remoteId, site: order.site, status: "active", billingCycle: selectedCycle, ip: info.ip || info.ip_address || null },
    })
await VpsProvisionJob.updateOne({ _id: jobId, workerId }, { $set: { status: "done", lastStep: "completed", leaseUntil: null, workerId: null, error: null } })
  }
  catch (error) {
    const message = providerDiagnosticMessage(error, "VPS provisioning failed")
    const provider = String(order.site || "CLOUDNEST")
    const packageName = String((order.info as any)?.packageName || (order.info as any)?.product_name || `VPS (#${order.vpsId})`)
    const shouldNotify = await shouldSendVpsProviderErrorTelegram(String(order.userId), provider, message).catch(() => true)
    if (shouldNotify) {
      await sendVpsProviderErrorTelegram({
        userId: String(order.userId),
        action: "Mua VPS",
        provider,
errorCode: (providerAttempt.response as any)?.error ?? (providerAttempt.response as any)?.code ?? (error as any)?.providerStatus ?? "PROVISIONING_ERROR",
        errorMessage: message,
        packageName,
        packageId: String(order.vpsId || ""),
        providerProductId: providerAttempt.productId || String((order.info as any)?.providerProductId || order.vpsId || ""),
        billingCycle: providerAttempt.selectedCycle || String(order.billingCycle || ""),
        os: providerAttempt.os || String((order.info as any)?.osName || (order.info as any)?.os || ""),
        addonCpu: providerAttempt.addonCpu ?? Number((order.info as any)?.addonCpu || 0),
        addonRam: providerAttempt.addonRam ?? Number((order.info as any)?.addonRam || 0),
        addonDisk: providerAttempt.addonDisk ?? Number((order.info as any)?.addonDisk || 0),
        requestBody: {
          "product-id": providerAttempt.productId || String((order.info as any)?.providerProductId || order.vpsId || ""),
          "billing-cycle": providerAttempt.selectedCycle || String(order.billingCycle || ""),
          os: providerAttempt.os || String((order.info as any)?.os || ""),
          "addon-cpu": providerAttempt.addonCpu ?? Number((order.info as any)?.addonCpu || 0),
          "addon-ram": providerAttempt.addonRam ?? Number((order.info as any)?.addonRam || 0),
          "addon-disk": providerAttempt.addonDisk ?? Number((order.info as any)?.addonDisk || 0),
        },
        responseBody: providerAttempt.response ?? {
          providerStatus: (error as any)?.providerStatus,
          message,
        },
        userAmount: Number(order.totalPrice || 0),
        apiAmount: Number((providerAttempt.response as any)?.total || (providerAttempt.response as any)?.cost || 0),
      })
    }
logger.error("VPS provisioning failed", error instanceof Error ? error : new Error(String(error)), { module: "vps-provision", orderId: String(order._id), jobId })
    // If the resource is already active and paid, only webhook delivery failed.
    // Retry the job to re-dispatch the stable event id; never alter payment.
    if (order.status === "active" && order.provisioningState === "active" && order.paymentStatus === "paid") {
await VpsProvisionJob.updateOne({ _id: jobId, workerId, status: "running" }, { $set: { status: "retry", error: message.slice(0, 2000), runAfter: new Date(Date.now() + 60000), leaseUntil: null, workerId: null } })
      return
    }
    const responseRejected = Boolean(providerAttempt.response) && !providerSucceeded(providerAttempt.response)
    const providerStatus = error instanceof ProviderHttpError ? error.providerStatus : null
    const definitiveHttpRejection = providerStatus !== null && providerStatus >= 400 && providerStatus < 500 && ![408, 409, 425].includes(providerStatus)
const localPreflightFailure = ["SERVICE_UNAVAILABLE", "PRECONDITION_FAILED", "BAD_REQUEST", "FORBIDDEN", "UNAUTHORIZED"].includes(String((error as any)?.code || ""))
    const outcomeIsKnownFailure = !providerRequestStarted || responseRejected || definitiveHttpRejection || localPreflightFailure
    if (outcomeIsKnownFailure) {
      const reservationAmount = Number((order.info as any)?.balanceReservationAmount || order.totalPrice || 0)
      let released = false
      if (["reserved", "reservation_pending"].includes(String(order.paymentStatus)) && Number.isSafeInteger(reservationAmount) && reservationAmount >= 0) {
        try {
released = Boolean(await releaseBalanceReservationAtomic(String(order.userId), reservationAmount, String((order.info as any)?.purchaseRootOrderId || order._id)))
        }
        catch (releaseError) {
          logger.error("Unable to release VPS reservation after confirmed provider rejection", releaseError as Error, {
            module: "vps-provision",
            orderId: String(order._id),
            amount: reservationAmount,
          })
        }
      }
      else {
        released = order.paymentStatus === "not_charged"
      }
      order.status = "failed"
      order.provisioningState = "failed"
      order.paymentStatus = released
        ? "not_charged"
        : ["reserved", "reservation_pending"].includes(String(order.paymentStatus))
          ? "release_pending"
          : "not_charged"
      order.info = {
        ...(order.info || {}),
        providerOutcome: "rejected",
        providerError: message.slice(0, 500),
providerErrorCode: String((providerAttempt.response as any)?.error ?? (providerAttempt.response as any)?.code ?? providerStatus ?? "PROVIDER_ERROR").slice(0, 100),
        providerHttpStatus: providerStatus,
        providerRequest: {
          productId: providerAttempt.productId,
          billingCycle: providerAttempt.selectedCycle,
          os: providerAttempt.os,
          addonCpu: providerAttempt.addonCpu,
          addonRam: providerAttempt.addonRam,
          addonDisk: providerAttempt.addonDisk,
        },
        providerResponseSummary: {
          error: (providerAttempt.response as any)?.error,
          code: (providerAttempt.response as any)?.code,
          message: (providerAttempt.response as any)?.message,
          status: (providerAttempt.response as any)?.status,
          metadataResult: (providerAttempt.response as any)?.metadata?.result,
        },
        balanceReservationStatus: released ? "released" : order.paymentStatus === "release_pending" ? "release_pending" : "not_created",
        failedAt: new Date().toISOString(),
      }
      await order.save().catch((saveError: any) => {
        logger.error("Unable to persist failed VPS order after provider rejection", saveError as Error, { module: "vps-provision", orderId: String(order._id) })
      })
await VpsProvisionJob.updateOne({ _id: jobId, workerId, status: "running" }, { $set: { status: "failed", lastStep: "provider_rejected", error: message.slice(0, 2000), leaseUntil: null, workerId: null } })
      return
    }
    // Timeout / connection loss / 5xx may have happened after provider created
    // the VM. Do not retry automatically and do not release the held amount.
    order.status = "pending"
    order.provisioningState = "reconciliation_required"
    order.paymentStatus = "reserved"
    order.info = {
      ...(order.info || {}),
      providerOutcome: "unknown",
      providerError: message.slice(0, 500),
providerErrorCode: String((providerAttempt.response as any)?.error ?? (providerAttempt.response as any)?.code ?? providerStatus ?? "UNKNOWN_PROVIDER_OUTCOME").slice(0, 100),
      providerHttpStatus: providerStatus,
      providerRequest: {
        productId: providerAttempt.productId,
        billingCycle: providerAttempt.selectedCycle,
        os: providerAttempt.os,
        addonCpu: providerAttempt.addonCpu,
        addonRam: providerAttempt.addonRam,
        addonDisk: providerAttempt.addonDisk,
      },
      providerResponseSummary: {
        error: (providerAttempt.response as any)?.error,
        code: (providerAttempt.response as any)?.code,
        message: (providerAttempt.response as any)?.message,
        status: (providerAttempt.response as any)?.status,
        metadataResult: (providerAttempt.response as any)?.metadata?.result,
      },
      balanceReservationStatus: "reserved",
      reconciliationRequiredAt: new Date().toISOString(),
    }
    await order.save().catch(() => undefined)
await VpsProvisionJob.updateOne({ _id: jobId, workerId, status: "running" }, { $set: { status: "failed", lastStep: "reconciliation_required", error: message.slice(0, 2000), leaseUntil: null, workerId: null } })
  }
}

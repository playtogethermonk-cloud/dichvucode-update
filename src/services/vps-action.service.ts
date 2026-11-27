import { createHash } from "node:crypto"
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { VpsActionJob, ensureVpsActionJobIndexes, type VpsPowerAction } from "@/models/vps-action-job.model"
import { VpsOrder } from "@/models/service-order.model"
import { ProviderHttpError, providerMessage, providerSucceeded, vpsAction } from "@/services/providers/vps-agency.client"
import { logger } from "@/lib/logger"

const LEASE_MS = 240_000 // Longer than the provider client max timeout (180s) plus safety margin.
const AUDIT_RETENTION_MS = 60 * 24 * 60 * 60 * 1000

export interface EnqueueVpsPowerActionInput {
  orderId: Types.ObjectId | string
  userId: Types.ObjectId | string
  provider: string
  remoteId: string
  action: VpsPowerAction
  requestId: string
}

function safeRequestKey(userId: string, requestId: string): string {
  return createHash("sha256").update(`${userId}:${requestId}`).digest("hex")
}

export async function enqueueVpsPowerAction(input: EnqueueVpsPowerActionInput) {
  await connectDB()
  await ensureVpsActionJobIndexes()
  const userId = String(input.userId)
  const requestId = String(input.requestId || "").trim()
  if (!requestId || requestId.length > 128) {
    throw new Error("Thiếu mã request để chống gửi lặp thao tác VPS")
  }

  const requestKey = safeRequestKey(userId, requestId)
  const byRequest = await VpsActionJob.findOne({ userId: input.userId, requestKey })
  if (byRequest) {
    if (
      String(byRequest.orderId) !== String(input.orderId) ||
      byRequest.action !== input.action ||
      byRequest.remoteId !== String(input.remoteId)
    ) {
      throw new Error("Mã request đã được sử dụng cho một thao tác VPS khác")
    }
    return byRequest
  }

  const activeJob = await VpsActionJob.findOne({ activeKey: String(input.orderId) }).sort({ createdAt: -1 })
  if (activeJob) {
    if (activeJob.status === "unknown") {
      throw new Error("Kết quả thao tác VPS trước đó chưa xác định. Để tránh gửi lệnh trùng, vui lòng liên hệ quản trị viên kiểm tra trạng thái máy trước khi thao tác tiếp.")
    }
    throw new Error("VPS đang xử lý một yêu cầu thao tác. Vui lòng chờ yêu cầu hiện tại hoàn tất hoặc tải lại trang để tiếp tục theo dõi.")
  }

  try {
    const job = await VpsActionJob.findOneAndUpdate(
      { userId: input.userId, requestKey },
      {
        $setOnInsert: {
          orderId: input.orderId,
          userId: input.userId,
          provider: String(input.provider || "CLOUDNEST").toUpperCase(),
          remoteId: String(input.remoteId),
          action: input.action,
          requestKey,
          activeKey: String(input.orderId),
          status: "pending",
          runAfter: new Date(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    if (!job) throw new Error("Không thể tạo yêu cầu thao tác VPS")
    if (
      String(job.orderId) !== String(input.orderId) ||
      job.action !== input.action ||
      job.remoteId !== String(input.remoteId)
    ) {
      throw new Error("Mã request đã được sử dụng cho một thao tác VPS khác")
    }
    return job
  } catch (error: any) {
    // Concurrent retry can race on the unique userId/requestKey index.
    if (error?.code === 11000) {
      const existing = await VpsActionJob.findOne({ userId: input.userId, requestKey })
      if (existing) {
        if (
          String(existing.orderId) !== String(input.orderId) ||
          existing.action !== input.action ||
          existing.remoteId !== String(input.remoteId)
        ) {
          throw new Error("Mã request đã được sử dụng cho một thao tác VPS khác")
        }
        return existing
      }
      const active = await VpsActionJob.findOne({ activeKey: String(input.orderId) })
      if (active?.status === "unknown") {
        throw new Error("Kết quả thao tác VPS trước đó chưa xác định. Để tránh gửi lệnh trùng, vui lòng liên hệ quản trị viên kiểm tra trạng thái máy trước khi thao tác tiếp.")
      }
      if (active) throw new Error("VPS đang xử lý một yêu cầu thao tác. Vui lòng chờ yêu cầu hiện tại hoàn tất hoặc tải lại trang để tiếp tục theo dõi.")
    }
    throw error
  }
}

function serializePowerActionJob(job: any) {
  if (!job) return null
  return {
    id: String(job._id),
    orderId: String(job.orderId),
    action: job.action,
    status: job.status,
    message: job.message || null,
    error: job.error || null,
    providerStatus: job.providerStatus ?? null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    finishedAt: job.finishedAt ?? null,
  }
}

export async function getVpsPowerActionStatus(userId: Types.ObjectId | string, jobId: string) {
  await connectDB()
  const job = await VpsActionJob.findOne({ _id: jobId, userId })
    .select("_id orderId action status message error providerStatus startedAt finishedAt createdAt updatedAt")
    .lean()
  return serializePowerActionJob(job)
}

/** Resume observing an unresolved operation after the customer refreshes the page. */
export async function getActiveVpsPowerActionStatus(userId: Types.ObjectId | string, orderId: Types.ObjectId | string) {
  await connectDB()
  const job = await VpsActionJob.findOne({ userId, orderId, activeKey: String(orderId) })
    .select("_id orderId action status message error providerStatus startedAt finishedAt createdAt updatedAt")
    .lean()
  return serializePowerActionJob(job)
}

export async function claimVpsPowerActionJob(workerId: string) {
  await connectDB()
  const now = new Date()
  return VpsActionJob.findOneAndUpdate(
    {
      status: "pending",
      runAfter: { $lte: now },
      $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }],
    },
    {
      $set: { status: "running", workerId, leaseUntil: new Date(now.getTime() + LEASE_MS), startedAt: now },
      $inc: { attempt: 1 },
    },
    { sort: { runAfter: 1, createdAt: 1 }, new: true }
  ).lean()
}

export async function markExpiredVpsPowerActionLeasesUnknown(now = new Date()): Promise<number> {
  await connectDB()
  const result = await VpsActionJob.updateMany(
    { status: "running", leaseUntil: { $lt: now } },
    {
      $set: {
        status: "unknown",
        error: "Worker mất lease khi lệnh đang được gửi tới nhà cung cấp; không tự gửi lại để tránh thực hiện lệnh hai lần.",
        message: "Chưa xác định được kết quả từ nhà cung cấp. Vui lòng kiểm tra trạng thái VPS trước khi thử lại.",
        finishedAt: now,
        leaseUntil: null,
        workerId: null,
      },
    }
  )
  return result.modifiedCount
}

function isOrderExpired(order: any): boolean {
  const status = String(order?.status || "").toLowerCase()
  if (["expired", "cancel", "cancelled", "deleted"].includes(status)) return true
  const expiry = order?.expiredAt || order?.endDate || order?.info?.next_due || order?.info?.["next-due-date"] || order?.info?.next_due_date
  if (!expiry) return false
  const raw = String(expiry).trim()
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  const parsed = dmy
    ? new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), 23, 59, 59, 999)
    : /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? new Date(`${raw}T23:59:59.999`)
      : new Date(raw)
  const time = parsed.getTime()
  return Number.isFinite(time) && time < Date.now()
}

export async function processVpsPowerActionJob(job: any, workerId: string): Promise<void> {
  const jobId = String(job._id)
  const filter = { _id: job._id, workerId, status: "running" }
  // Provider token acquisition + action call may each consume the configured
  // HTTP timeout. Extend the lease while this worker is alive; a crashed process
  // stops heartbeating and is moved to `unknown` by the next worker tick.
  const heartbeat = setInterval(() => {
    void VpsActionJob.updateOne(filter, { $set: { leaseUntil: new Date(Date.now() + LEASE_MS) } }).catch((error) => {
      logger.warn("VPS action job lease heartbeat failed", {
        module: "vps-action-worker",
        jobId,
        message: error instanceof Error ? error.message : String(error),
      })
    })
  }, 30_000)
  heartbeat.unref?.()
  let providerCallStarted = false
  try {
    const order = await VpsOrder.findOne({ _id: job.orderId, userId: job.userId })
    if (!order) throw new Error("Không tìm thấy đơn VPS khi xử lý yêu cầu")
    if (isOrderExpired(order)) throw new Error("Dịch vụ VPS đã hết hạn hoặc bị hủy. Chỉ được phép gia hạn dịch vụ.")

    providerCallStarted = true
    const response = await vpsAction(String(job.provider), {
      remoteId: String(job.remoteId),
      action: job.action,
    })
    if (!providerSucceeded(response)) {
      const message = providerMessage(response, "Nhà cung cấp không xác nhận thực hiện thao tác VPS")
      await VpsActionJob.updateOne(filter, {
        $set: {
          status: "failed",
          error: String(message).slice(0, 1200),
          message: String(message).slice(0, 1200),
          finishedAt: new Date(),
          expiresAt: new Date(Date.now() + AUDIT_RETENTION_MS),
          leaseUntil: null,
          workerId: null,
        },
        $unset: { activeKey: 1 },
      })
      return
    }

    const info: Record<string, any> = { ...(order.info as any || {}) }
    if (job.action === "on") {
      info["vps-status"] = "running"
      info["html-vps-status"] = '<span class="text-success">Đang hoạt động</span>'
    } else if (job.action === "off") {
      info["vps-status"] = "off"
      info["html-vps-status"] = '<span class="text-secondary">Đã tắt</span>'
    } else {
      info["vps-status"] = "restarting"
      info["html-vps-status"] = '<span class="text-warning">Đang khởi động lại</span>'
    }
    order.info = info
    order.markModified("info")
    if (String(order.status).toLowerCase() !== "expired") order.status = "active"
    await order.save()

    await VpsActionJob.updateOne(filter, {
      $set: {
        status: "completed",
        message: job.action === "on" ? "Khởi động VPS thành công" : job.action === "off" ? "Tắt VPS thành công" : "Đã gửi lệnh khởi động lại VPS thành công",
        error: null,
        finishedAt: new Date(),
        expiresAt: new Date(Date.now() + AUDIT_RETENTION_MS),
        leaseUntil: null,
        workerId: null,
      },
      $unset: { activeKey: 1 },
    })
  } catch (error: any) {
    const providerStatus = error instanceof ProviderHttpError ? error.providerStatus : null
    const definitiveFailure = !providerCallStarted || (
      providerStatus !== null && providerStatus >= 400 && providerStatus < 500 && ![408, 409, 425].includes(providerStatus)
    )
    const outcomeUnknown = providerCallStarted && !definitiveFailure && (
      providerStatus === null || providerStatus >= 500 || [408, 409, 425].includes(providerStatus)
    )
    const message = error instanceof Error ? error.message : "Không thể thực hiện thao tác VPS"
    await VpsActionJob.updateOne(filter, {
      $set: {
        status: outcomeUnknown ? "unknown" : "failed",
        error: String(message).slice(0, 1200),
        message: outcomeUnknown
          ? "Nhà cung cấp chưa xác nhận kết quả. Hệ thống không tự gửi lại lệnh để tránh thao tác trùng; vui lòng kiểm tra trạng thái VPS."
          : String(message).slice(0, 1200),
        providerStatus,
        finishedAt: new Date(),
        ...(outcomeUnknown ? {} : { expiresAt: new Date(Date.now() + AUDIT_RETENTION_MS) }),
        leaseUntil: null,
        workerId: null,
      },
      ...(outcomeUnknown ? {} : { $unset: { activeKey: 1 } }),
    })
    logger.error("VPS power action job failed", error instanceof Error ? error : new Error(String(error)), {
      module: "vps-action-worker",
      jobId,
      orderId: String(job.orderId),
      provider: String(job.provider),
      action: String(job.action),
      providerStatus,
      status: outcomeUnknown ? "unknown" : "failed",
    })
  } finally {
    clearInterval(heartbeat)
  }
}

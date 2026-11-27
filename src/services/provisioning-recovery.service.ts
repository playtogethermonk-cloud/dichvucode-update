/**
 * ProvisioningRecovery — port `src/lib/provisioning-recovery.ts` của vnhost.vn sang MongoDB.
 *
 * Ghi nhận trường hợp nhà cung cấp đã thực thi thành công nhưng bản ghi nội bộ
 * chưa đồng bộ được. Upsert theo UNIQUE (kind, provider, remoteId).
 *
 * Không tự động hoàn tiền, không tự retry tiền — chỉ retry đồng bộ DB
 * (đúng như bản gốc: việc xử lý là thao tác admin).
 */
import mongoose from "mongoose"
import { ProvisioningRecovery, type ProvisioningRecoveryKind } from "@/models/provisioning-recovery.model"
import { HostingOrder, VpsOrder } from "@/models/service-order.model"
import { logger } from "@/lib/logger"

export interface RecordProvisioningRecoveryInput {
  kind: ProvisioningRecoveryKind
  userId?: string | null
  provider: string
  remoteId: string
  status: string
  payload?: Record<string, unknown> | null
  lastError?: string | null
}

export async function recordProvisioningRecovery(
  input: RecordProvisioningRecoveryInput
): Promise<void> {
  try {
    await ProvisioningRecovery.updateOne(
      { kind: input.kind, provider: input.provider, remoteId: input.remoteId },
      {
        $set: {
          userId: input.userId ?? null,
          status: input.status,
          payload: input.payload ?? null,
          lastError: input.lastError ? String(input.lastError).slice(0, 2000) : null,
        },
        $inc: { attempts: 1 },
        $setOnInsert: {
          kind: input.kind,
          provider: input.provider,
          remoteId: input.remoteId,
        },
      },
      { upsert: true }
    )
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err))
    logger.error("recordProvisioningRecovery failed", error, {
      module: "provisioning-recovery",
      kind: input.kind,
      provider: input.provider,
      remoteId: input.remoteId,
    })
  }
}

export async function markProvisioningRecoveryResolved(
  kind: ProvisioningRecoveryKind,
  provider: string,
  remoteId: string,
  status = "completed_verified"
): Promise<void> {
  await ProvisioningRecovery.updateOne(
    { kind, provider, remoteId },
    { $set: { status, lastError: null } }
  ).catch(() => undefined)
}

export interface ListProvisioningRecoveryInput {
  page: number
  limit: number
  status?: string
  kind?: string
  search?: string
}

export async function listProvisioningRecovery(input: ListProvisioningRecoveryInput) {
  const query: Record<string, any> = {}

  if (input.status === "pending") {
    query.status = {
      $in: ["provider_created_db_pending", "provider_applied_db_pending", "processing", "retry_failed"],
    }
  } else if (input.status === "resolved") {
    query.status = { $in: ["resolved", "manual_resolved", "completed_verified"] }
  } else if (input.status && input.status !== "all") {
    query.status = input.status
  }

  if (input.kind && input.kind !== "all") {
    query.kind = input.kind
  }

  if (input.search && input.search.trim()) {
    const s = input.search.trim()
    query.$or = [
      { remoteId: { $regex: s, $options: "i" } },
      { provider: { $regex: s, $options: "i" } },
      { lastError: { $regex: s, $options: "i" } },
    ]
  }

  const skip = (Math.max(1, input.page) - 1) * input.limit
  const [total, pendingCount, docs] = await Promise.all([
    ProvisioningRecovery.countDocuments(query),
    ProvisioningRecovery.countDocuments({
      status: {
        $in: ["provider_created_db_pending", "provider_applied_db_pending", "processing", "retry_failed"],
      },
    }),
    ProvisioningRecovery.find(query)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(input.limit)
      .populate("userId", "username email")
      .lean(),
  ])

  const items = docs.map((doc: any) => ({
    id: String(doc._id),
    kind: doc.kind,
    provider: doc.provider,
    remoteId: doc.remoteId,
    status: doc.status,
    lastError: doc.lastError,
    payload: doc.payload,
    attempts: doc.attempts || 0,
    userId: doc.userId ? String(doc.userId._id || doc.userId) : null,
    customerUsername: doc.userId && typeof doc.userId === "object" ? doc.userId.username : null,
    customerEmail: doc.userId && typeof doc.userId === "object" ? doc.userId.email : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }))

  return {
    items: JSON.parse(JSON.stringify(items)),
    total,
    pendingCount,
    page: input.page,
    limit: input.limit,
    pages: Math.ceil(total / input.limit) || 1,
  }
}

export async function retryProvisioningRecovery(id: string, adminUserId?: string) {
  const doc = await ProvisioningRecovery.findById(id)
  if (!doc) {
    throw new Error("Không tìm thấy yêu cầu đồng bộ lỗi dịch vụ")
  }

  if (["resolved", "manual_resolved", "completed_verified"].includes(doc.status)) {
    throw new Error("Bản ghi này đã được xử lý hoàn tất trước đó")
  }

  const payload: Record<string, any> =
    doc.payload && typeof doc.payload === "object" ? (doc.payload as Record<string, any>) : {}

  try {
    if (doc.kind === "hosting") {
      const orderId = payload.orderId || payload.id
      const domainName = (payload.domain || payload.domainName || doc.remoteId || "").toLowerCase().trim()
      let order = null
      if (orderId && mongoose.isValidObjectId(orderId)) {
        order = await HostingOrder.findById(orderId)
      }
      if (!order && domainName) {
        order = await HostingOrder.findOne({ domainName })
      }

      if (order) {
        order.status = "active"
        order.provisioningState = "active"
        if (payload.ip || payload.serverIp) {
          order.serverIp = String(payload.ip || payload.serverIp)
        }
        if (payload.username) {
          order.username = String(payload.username)
        }
        if (payload.whmServerId) {
          order.whmServerId = String(payload.whmServerId)
        }
        await order.save()
      } else {
        if (!domainName || !doc.userId) {
          throw new Error("Thiếu dữ liệu (domain/userId) để tạo lại bản ghi HostingOrder")
        }
        await HostingOrder.create({
          userId: doc.userId,
          packageId: payload.packageId || "default",
          provider: doc.provider || "WHM",
          serverIp: payload.ip || payload.serverIp || null,
          whmServerId: payload.whmServerId || null,
          username: payload.username || null,
          domainName,
          price: Number(payload.price || 0),
          month: Number(payload.month || 1),
          total: Number(payload.total || 0),
          status: "active",
          provisioningState: "active",
          startDate: new Date(),
          endDate: payload.endDate
            ? new Date(payload.endDate)
            : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        })
      }
    } else if (doc.kind === "vps") {
      const orderId = payload.orderId || payload.id
      const remoteId = doc.remoteId || payload.remoteId
      let vps = null
      if (orderId && mongoose.isValidObjectId(orderId)) {
        vps = await VpsOrder.findById(orderId)
      }
      if (!vps && remoteId) {
        vps = await VpsOrder.findOne({ site: doc.provider as any, remoteId: String(remoteId) })
      }

      const createdIp = payload.ip || payload.vpsIp || (payload.info && payload.info.ip) || null

      if (vps) {
        vps.remoteId = String(remoteId)
        vps.status = "active"
        vps.provisioningState = "active"
        const curInfo: Record<string, any> = (vps.info as Record<string, any>) || {}
        if (createdIp) curInfo.ip = createdIp
        curInfo["vps-status"] = "active"
        if (payload.password) curInfo.password = payload.password
        vps.info = curInfo
        vps.markModified("info")
        await vps.save()
      } else {
        if (!doc.userId) {
          throw new Error("Thiếu thông tin khách hàng (userId) để khôi phục đơn VPS")
        }
        await VpsOrder.create({
          userId: doc.userId,
          vpsId: payload.vpsId || "1",
          remoteId: String(remoteId),
          site: doc.provider as any,
          billingCycle: payload.billingCycle || "1_month",
          billingCycleDay: payload.billingCycleDay || 30,
          info: {
            ip: createdIp,
            "vps-status": "active",
            password: payload.password || null,
            ...(payload.info || {}),
          },
          status: "active",
          provisioningState: "active",
          price: Number(payload.price || 0),
          totalPrice: Number(payload.totalPrice || payload.price || 0),
        })
      }
    } else if (doc.kind === "vps_action") {
      const localId = payload.localId || payload.orderId || payload.id
      const action = String(payload.action || "")
      if (!localId || !mongoose.isValidObjectId(localId)) {
        throw new Error("Thiếu ID đơn VPS nội bộ để khôi phục thao tác")
      }
      const vps = await VpsOrder.findById(localId)
      if (!vps) {
        throw new Error("Không tìm thấy đơn VPS nội bộ với ID: " + localId)
      }

      if (["on", "off", "restart", "rebuild"].includes(action)) {
        vps.status = (payload.desiredStatus as any) || "active"
        const curInfo: Record<string, any> = (vps.info as Record<string, any>) || {}
        curInfo["vps-status"] = action === "off" ? "off" : "active"
        vps.info = curInfo
        vps.markModified("info")
        await vps.save()
      } else if (action === "cancel") {
        vps.status = "cancel"
        const curInfo: Record<string, any> = (vps.info as Record<string, any>) || {}
        curInfo["vps-status"] = "cancel"
        vps.info = curInfo
        vps.markModified("info")
        await vps.save()
      } else if (action === "renew") {
        vps.totalPrice = Number(vps.totalPrice || 0) + Number(payload.amount || 0)
        vps.status = "active"
        const curInfo: Record<string, any> = (vps.info as Record<string, any>) || {}
        curInfo["vps-status"] = "active"
        if (payload.nextDueDate) curInfo.next_due_date = payload.nextDueDate
        vps.info = curInfo
        vps.markModified("info")
        await vps.save()
      } else {
        if (payload.desiredStatus) {
          vps.status = payload.desiredStatus as any
        }
        await vps.save()
      }
    } else if (doc.kind === "hosting_action") {
      const localId = payload.localId || payload.orderId || payload.id
      const action = String(payload.action || "")
      if (!localId || !mongoose.isValidObjectId(localId)) {
        throw new Error("Thiếu ID đơn Hosting nội bộ để khôi phục thao tác")
      }
      const hosting = await HostingOrder.findById(localId)
      if (!hosting) {
        throw new Error("Không tìm thấy đơn Hosting nội bộ với ID: " + localId)
      }

      if (["change-password", "reinstall", "unsuspend"].includes(action)) {
        hosting.status = "active"
        hosting.provisioningState = "active"
        await hosting.save()
      } else if (action === "suspend") {
        hosting.status = "suspended"
        await hosting.save()
      } else if (action === "renew") {
        hosting.total = Number(hosting.total || 0) + Number(payload.amount || 0)
        hosting.status = "active"
        hosting.provisioningState = "active"
        if (payload.endDate) hosting.endDate = new Date(payload.endDate)
        await hosting.save()
      } else {
        if (payload.desiredStatus) {
          hosting.status = payload.desiredStatus as any
        }
        await hosting.save()
      }
    }

    doc.status = "resolved"
    doc.lastError = null
    await doc.save()

    return { success: true, message: "Đồng bộ dữ liệu nội bộ thành công" }
  } catch (err: any) {
    doc.status = "retry_failed"
    doc.lastError = String(err?.message || err).slice(0, 2000)
    await doc.save().catch(() => undefined)
    throw new Error(`Đồng bộ thất bại: ${err?.message || err}`)
  }
}

export async function resolveProvisioningRecovery(id: string, note?: string, adminUserId?: string) {
  const doc = await ProvisioningRecovery.findById(id)
  if (!doc) {
    throw new Error("Không tìm thấy yêu cầu đồng bộ lỗi dịch vụ")
  }

  doc.status = "manual_resolved"
  doc.lastError = note ? `Đã xử lý thủ công: ${note}` : "Đã xử lý thủ công bởi admin"
  await doc.save()

  return { success: true, message: "Đã đánh dấu xử lý thủ công" }
}

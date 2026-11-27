import { createHash } from "crypto"
import { TRPCError } from "@trpc/server"
import { sendTelegramAdmin } from "@/lib/send-telegram"
import { getSiteOptions } from "@/models/setting.model"
import { User } from "@/models/user.model"
import { VpsProviderRateLimit } from "@/models/vps-provider-rate-limit.model"

export function isProviderInsufficientBalanceError(message: string): boolean {
  if (!message || typeof message !== "string") return false
  return /số\s*dư[^\n]{0,120}(?:không\s*đủ|không\s*đủ\s*để|hết)|(?:đại\s*lý|agency)[^\n]{0,120}(?:số\s*dư|không\s*đủ|hết\s*tiền)|hết\s*tiền|không\s*đủ\s*tiền|insufficient[^\n]{0,80}(?:balance|credit|fund)|not\s*enough\s*(?:balance|credit|money)/i.test(
    message
  )
}

export interface VpsProviderErrorNotificationInput {
  userId?: string
  username?: string
  email?: string
  action: "Mua VPS" | "Gia hạn VPS" | "Nâng cấp cấu hình VPS"
  provider: string
  errorCode?: string | number
  errorMessage: string
  packageName?: string
  packageId?: string | number
  providerProductId?: string | number
  billingCycle?: string
  os?: string
  addonCpu?: number
  addonRam?: number
  addonDisk?: number
  requestBody?: unknown
  responseBody?: unknown
  userAmount: number
  apiAmount?: number
}

function escapeTelegramHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

function redactProviderPayload(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[depth-limit]"
  if (Array.isArray(value)) return value.slice(0, 30).map((item) => redactProviderPayload(item, depth + 1))
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value as Record<string, unknown>).slice(0, 60)) {
      if (/(?:secret|token|password|passwd|authorization|api[-_]?key|credential)/i.test(key)) {
        result[key] = "[REDACTED]"
      } else {
        result[key] = redactProviderPayload(child, depth + 1)
      }
    }
    return result
  }
  if (typeof value === "string") return value.slice(0, 1200)
  return value
}

function safeJson(value: unknown, maxLength = 1800): string {
  let result = "{}"
  try {
    result = JSON.stringify(redactProviderPayload(value))
  } catch {
    result = JSON.stringify({ value: "[unserializable]" })
  }
  if (result.length > maxLength) result = `${result.slice(0, maxLength)}…[truncated]`
  return escapeTelegramHtml(result)
}

function localTime(date = new Date()): string {
  return date.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
}

/**
 * Send detailed admin alert for every confirmed or ambiguous provider API failure.
 * Dynamic values are HTML escaped and provider payload secrets are redacted before
 * being interpolated into the admin-editable Telegram HTML template.
 */
export async function sendVpsProviderErrorTelegram(
  input: VpsProviderErrorNotificationInput
): Promise<void> {
  try {
    let username = input.username || ""
    let email = input.email || ""

    if (input.userId && (!username || !email)) {
      const user = (await User.findById(input.userId).select("username email").lean()) as any
      if (user) {
        username = username || user.username || ""
        email = email || user.email || ""
      }
    }

    const vars: Record<string, string> = {
      username: escapeTelegramHtml(username || "Khách"),
      action: escapeTelegramHtml(input.action),
      provider: escapeTelegramHtml(String(input.provider || "CLOUDNEST").toUpperCase()),
      error_code: escapeTelegramHtml(input.errorCode ?? "N/A"),
      error_message: escapeTelegramHtml(input.errorMessage || "Không có thông tin lỗi từ nhà cung cấp"),
      package_name: escapeTelegramHtml(input.packageName || "Cloud VPS"),
      package_id: escapeTelegramHtml(input.packageId ?? ""),
      provider_product_id: escapeTelegramHtml(input.providerProductId ?? ""),
      billing_cycle: escapeTelegramHtml(input.billingCycle || "1 Tháng"),
      os: escapeTelegramHtml(input.os || "Mặc định"),
      addon_cpu: escapeTelegramHtml(input.addonCpu ?? 0),
      addon_ram: escapeTelegramHtml(input.addonRam ?? 0),
      addon_disk: escapeTelegramHtml(input.addonDisk ?? 0),
      request_json: safeJson(input.requestBody, 1000),
      response_json: safeJson(input.responseBody, 1000),
      email: escapeTelegramHtml(email || "Chưa cập nhật"),
      user_amount: Number(input.userAmount || 0).toLocaleString("vi-VN"),
      api_amount: Number(input.apiAmount || 0).toLocaleString("vi-VN"),
      time: escapeTelegramHtml(localTime()),
    }

    const result = await sendTelegramAdmin("admin_vps_provider_error", vars)
    if (!result.success) {
      console.warn("[sendVpsProviderErrorTelegram] Telegram delivery failed:", result.error || "unknown error")
    }
  } catch (error) {
    console.error("[sendVpsProviderErrorTelegram] failed:", error)
  }
}

export interface VpsProviderSpamBlockedInput {
  userId: string
  provider: string
  failureCount: number
  maxAttempts: number
  blockSeconds: number
  blockedUntil: Date
  errorMessage: string
}

/** Send exactly once when the provider-failure guard transitions into blocked. */
export async function sendVpsProviderSpamBlockedTelegram(
  input: VpsProviderSpamBlockedInput
): Promise<void> {
  try {
    const user = (await User.findById(input.userId).select("username email").lean()) as any
    const result = await sendTelegramAdmin("admin_vps_spam_blocked", {
      username: escapeTelegramHtml(user?.username || "Khách"),
      user_id: escapeTelegramHtml(input.userId),
      provider: escapeTelegramHtml(String(input.provider || "CLOUDNEST").toUpperCase()),
      failure_count: String(input.failureCount),
      max_attempts: String(input.maxAttempts),
      block_seconds: String(input.blockSeconds),
      blocked_until: escapeTelegramHtml(localTime(input.blockedUntil)),
      error_message: escapeTelegramHtml(input.errorMessage.slice(0, 500)),
      time: escapeTelegramHtml(localTime()),
    })
    if (!result.success) {
      console.warn("[sendVpsProviderSpamBlockedTelegram] Telegram delivery failed:", result.error || "unknown error")
    }
  } catch (error) {
    console.error("[sendVpsProviderSpamBlockedTelegram] failed:", error)
  }
}

/**
 * Throttle repeated identical provider error notifications per user. A changed
 * provider error is sent immediately; the same error is sent at most once/minute.
 */
export async function shouldSendVpsProviderErrorTelegram(
  userId: string,
  provider: string,
  errorMessage: string
): Promise<boolean> {
  const fingerprint = createHash("sha256")
    .update(`${String(provider || "").toUpperCase()}|${String(errorMessage || "").trim().toLowerCase()}`)
    .digest("hex")
  const now = new Date()
  const cutoff = new Date(now.getTime() - 60_000)

  try {
    await VpsProviderRateLimit.updateOne(
      { userId },
      { $setOnInsert: { userId, failures: 0, windowStartedAt: now, blockedUntil: null } },
      { upsert: true }
    )
  } catch (error: any) {
    if (error?.code !== 11000) throw error
  }

  const claimed = await VpsProviderRateLimit.findOneAndUpdate(
    {
      userId,
      $or: [
        { lastProviderErrorFingerprint: { $ne: fingerprint } },
        { lastProviderErrorNotifiedAt: null },
        { lastProviderErrorNotifiedAt: { $exists: false } },
        { lastProviderErrorNotifiedAt: { $lte: cutoff } },
      ],
    },
    { $set: { lastProviderErrorFingerprint: fingerprint, lastProviderErrorNotifiedAt: now } },
    { new: true }
  )
  return !!claimed
}

const RATE_KEYS = ["vps_api_error_max_attempts", "vps_api_error_block_seconds"]
async function rateConfig() {
  const values = await getSiteOptions(RATE_KEYS)
  const maxAttempts = Math.max(1, Math.min(100, Number(values.vps_api_error_max_attempts || 5)))
  const blockSeconds = Math.max(1, Math.min(86_400, Number(values.vps_api_error_block_seconds || 300)))
  return { maxAttempts, blockSeconds }
}

export async function assertVpsProviderNotBlocked(userId: string): Promise<void> {
  const row = await VpsProviderRateLimit.findOne({ userId }).lean()
  if (row?.blockedUntil && new Date(row.blockedUntil).getTime() > Date.now()) {
    const seconds = Math.max(1, Math.ceil((new Date(row.blockedUntil).getTime() - Date.now()) / 1000))
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `Thao tác mua VPS đang bị tạm khóa do lỗi API nhà cung cấp lặp lại. Vui lòng thử lại sau ${seconds} giây.`,
      cause: { retryAfter: seconds, reason: "vps_provider_failure_guard" },
    })
  }
}

export interface VpsProviderFailureLimitResult {
  blocked: boolean
  newlyBlocked: boolean
  failures: number
  maxAttempts: number
  blockSeconds: number
  blockedUntil: Date | null
}

/**
 * Count repeated insufficient-provider-balance responses per VNHost user.
 * The transition into blocked is a compare-and-set, so concurrent purchases
 * still create only one Telegram spam-block alert.
 */
export async function recordVpsProviderInsufficientBalance(
  userId: string
): Promise<VpsProviderFailureLimitResult> {
  const config = await rateConfig()
  const now = new Date()
  const windowStart = new Date(now.getTime() - config.blockSeconds * 1000)

  // Start a fresh failure window once the previous rolling window has expired.
  await VpsProviderRateLimit.updateOne(
    { userId, windowStartedAt: { $lt: windowStart } },
    { $set: { failures: 0, windowStartedAt: now, blockedUntil: null } }
  )

  // Ensure the user bucket exists before incrementing. Duplicate-key races are benign.
  try {
    await VpsProviderRateLimit.updateOne(
      { userId },
      { $setOnInsert: { userId, failures: 0, windowStartedAt: now, blockedUntil: null } },
      { upsert: true }
    )
  } catch (error: any) {
    if (error?.code !== 11000) throw error
  }

  const incremented = await VpsProviderRateLimit.findOneAndUpdate(
    {
      userId,
      $or: [
        { blockedUntil: null },
        { blockedUntil: { $exists: false } },
        { blockedUntil: { $lte: now } },
      ],
    },
    { $inc: { failures: 1 } },
    { new: true }
  )

  if (!incremented) {
    const current = (await VpsProviderRateLimit.findOne({ userId }).lean()) as any
    return {
      blocked: true,
      newlyBlocked: false,
      failures: Number(current?.failures || config.maxAttempts),
      maxAttempts: config.maxAttempts,
      blockSeconds: config.blockSeconds,
      blockedUntil: current?.blockedUntil ? new Date(current.blockedUntil) : null,
    }
  }

  let blockedUntil: Date | null = incremented.blockedUntil ? new Date(incremented.blockedUntil) : null
  let newlyBlocked = false

  if (incremented.failures >= config.maxAttempts && (!blockedUntil || blockedUntil.getTime() <= now.getTime())) {
    const nextBlockedUntil = new Date(now.getTime() + config.blockSeconds * 1000)
    const transition = await VpsProviderRateLimit.findOneAndUpdate(
      {
        userId,
        $or: [
          { blockedUntil: null },
          { blockedUntil: { $exists: false } },
          { blockedUntil: { $lte: now } },
        ],
      },
      { $set: { blockedUntil: nextBlockedUntil } },
      { new: true }
    )
    if (transition) {
      newlyBlocked = true
      blockedUntil = nextBlockedUntil
    }
  }

  const isBlocked = !!blockedUntil && blockedUntil.getTime() > now.getTime()
  return {
    blocked: isBlocked,
    newlyBlocked,
    failures: Number(incremented.failures || 0),
    maxAttempts: config.maxAttempts,
    blockSeconds: config.blockSeconds,
    blockedUntil,
  }
}

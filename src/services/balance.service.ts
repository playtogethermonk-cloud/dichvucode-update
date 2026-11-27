/**
 * Balance controller — shared atomic balance operations cho mọi module
 * có giao dịch tiền (order, service, domain, cronjob, ...).
 *
 * Pattern: CAS (compare-and-set) trên số dư khả dụng = money - reservedMoney để chống race.
 */
import { TRPCError } from "@trpc/server"
import type { Types } from "mongoose"
import { User } from "@/models/user.model"
import { LogBalance } from "@/models/log.model"
import { logger } from "@/lib/logger"
import { invalidateCurrentUser } from "@/services/auth.service"
import { emitToUser } from "@/lib/realtime/emit"

/** Best-effort invalidate user cache sau mỗi balance change. */
function invalidateUserCache(userId: Types.ObjectId | string): void {
  invalidateCurrentUser(String(userId))
}

export interface BalanceUpdate {
  moneyBefore: number
  moneyAfter: number
}

export interface BalanceReservationUpdate extends BalanceUpdate {
  reservedBefore: number
  reservedAfter: number
  availableAfter: number
  idempotent?: boolean
}

function reservationPath(referenceId: string) {
  // Reservation references are Mongo ObjectIds; this also prevents update-path injection.
  if (!/^[a-f\d]{24}$/i.test(referenceId)) {
    throw new Error("Invalid balance reservation reference")
  }
  return `balanceReservations.${referenceId}`
}

/**
 * Quick check số dư trước khi đụng DB write. Throw nếu thiếu.
 * Trả về user doc tối thiểu (money + username).
 */
export async function ensureUserHasBalance(
  userId: Types.ObjectId | string,
  required: number
) {
  const user = (await User.findById(userId).select("money reservedMoney username").lean()) as any
  if (!user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Người dùng không tồn tại" })
  }
  const available = Number(user.money ?? 0) - Number(user.reservedMoney ?? 0)
  if (available < required) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Số dư không đủ. Cần ${required.toLocaleString()}đ`,
    })
  }
  return user
}

/**
 * CAS deduct balance — atomic.
 * Trả về `{ moneyBefore, moneyAfter }` nếu OK, null nếu race condition.
 *
 * Caller phải xử lý null (rollback compensating).
 */
export async function deductBalanceAtomic(
  userId: Types.ObjectId | string,
  amount: number
): Promise<BalanceUpdate | null> {
  if (amount <= 0) return { moneyBefore: 0, moneyAfter: 0 }
  const updated = (await User.findOneAndUpdate(
    {
      _id: userId,
      $expr: {
        $gte: [
          { $subtract: [{ $ifNull: ["$money", 0] }, { $ifNull: ["$reservedMoney", 0] }] },
          amount,
        ],
      },
    },
    { $inc: { money: -amount } },
    { new: true, projection: { money: 1, reservedMoney: 1 } }
  )) as any
  if (!updated) return null
  void invalidateUserCache(userId)
  emitToUser(userId, "balance:update", {
    money: updated.money,
    reservedMoney: Number(updated.reservedMoney ?? 0),
    availableMoney: Number(updated.money ?? 0) - Number(updated.reservedMoney ?? 0),
  })
  return {
    moneyAfter: updated.money,
    moneyBefore: updated.money + amount,
  }
}

/**
 * Reserve funds without changing `money`. The available balance is reduced
 * atomically so another module cannot spend funds while VPS provisioning runs.
 */
export async function reserveBalanceAtomic(
  userId: Types.ObjectId | string,
  amount: number,
  referenceId: string
): Promise<BalanceReservationUpdate | null> {
  if (!Number.isSafeInteger(amount) || amount < 0) return null
  const path = reservationPath(referenceId)
  const now = new Date()

  // Keep the embedded idempotency ledger bounded. Active reservations are
  // never pruned; retain the 100 most recent terminal entries for retry safety.
  const walletSnapshot = (await User.findById(userId).select("balanceReservations").lean()) as any
  if (!walletSnapshot) return null
  const reservationEntries = Object.entries(walletSnapshot.balanceReservations || {}) as Array<[string, any]>
  const terminalEntries = reservationEntries
    .filter(([id, entry]) => id !== referenceId && entry && entry.status !== "reserved")
    .sort((a, b) => {
      const aTime = new Date(a[1]?.updatedAt || a[1]?.createdAt || 0).getTime()
      const bTime = new Date(b[1]?.updatedAt || b[1]?.createdAt || 0).getTime()
      return aTime - bTime
    })
  const entriesToPrune = terminalEntries.slice(0, Math.max(0, terminalEntries.length - 99))
  const unsetPaths = Object.fromEntries(entriesToPrune.map(([id]) => [`balanceReservations.${id}`, ""]))
  const update: Record<string, any> = {
    $inc: { reservedMoney: amount },
    $set: { [path]: { amount, status: "reserved", createdAt: now, updatedAt: now } },
  }
  if (Object.keys(unsetPaths).length > 0) update.$unset = unsetPaths

  const updated = (await User.findOneAndUpdate(
    {
      _id: userId,
      [path]: { $exists: false },
      $expr: {
        $gte: [
          { $subtract: [{ $ifNull: ["$money", 0] }, { $ifNull: ["$reservedMoney", 0] }] },
          amount,
        ],
      },
    },
    update,
    { new: true, projection: { money: 1, reservedMoney: 1 } }
  )) as any

  if (!updated) return null
  void invalidateUserCache(userId)
  const money = Number(updated.money ?? 0)
  const reserved = Number(updated.reservedMoney ?? 0)
  emitToUser(userId, "balance:update", { money, reservedMoney: reserved, availableMoney: money - reserved })
  return {
    moneyBefore: money,
    moneyAfter: money,
    reservedBefore: reserved - amount,
    reservedAfter: reserved,
    availableAfter: money - reserved,
  }
}

/** Convert a held amount into a real debit exactly once. */
export async function consumeBalanceReservationAtomic(
  userId: Types.ObjectId | string,
  amount: number,
  referenceId: string
): Promise<BalanceReservationUpdate | null> {
  if (!Number.isSafeInteger(amount) || amount < 0) return null
  const path = reservationPath(referenceId)
  const statusPath = `${path}.status`
  const amountPath = `${path}.amount`
  const updated = (await User.findOneAndUpdate(
    {
      _id: userId,
      [statusPath]: "reserved",
      [amountPath]: amount,
      reservedMoney: { $gte: amount },
      money: { $gte: amount },
    },
    {
      $inc: { money: -amount, reservedMoney: -amount },
      $set: { [statusPath]: "consumed", [`${path}.updatedAt`]: new Date() },
    },
    { new: true, projection: { money: 1, reservedMoney: 1 } }
  )) as any

  if (updated) {
    void invalidateUserCache(userId)
    const money = Number(updated.money ?? 0)
    const reserved = Number(updated.reservedMoney ?? 0)
    emitToUser(userId, "balance:update", { money, reservedMoney: reserved, availableMoney: money - reserved })
    return {
      moneyBefore: money + amount,
      moneyAfter: money,
      reservedBefore: reserved + amount,
      reservedAfter: reserved,
      availableAfter: money - reserved,
    }
  }

  const current = (await User.findById(userId).select(`money reservedMoney ${statusPath} ${amountPath}`).lean()) as any
  if (current?.balanceReservations?.[referenceId]?.status === "consumed" && Number(current.balanceReservations[referenceId].amount) === amount) {
    const money = Number(current.money ?? 0)
    const reserved = Number(current.reservedMoney ?? 0)
    return {
      moneyBefore: money + amount,
      moneyAfter: money,
      reservedBefore: reserved,
      reservedAfter: reserved,
      availableAfter: money - reserved,
      idempotent: true,
    }
  }
  return null
}

/** Release a held amount after a confirmed provider rejection; no refund occurs. */
export async function releaseBalanceReservationAtomic(
  userId: Types.ObjectId | string,
  amount: number,
  referenceId: string
): Promise<BalanceReservationUpdate | null> {
  if (!Number.isSafeInteger(amount) || amount < 0) return null
  const path = reservationPath(referenceId)
  const statusPath = `${path}.status`
  const amountPath = `${path}.amount`
  const updated = (await User.findOneAndUpdate(
    {
      _id: userId,
      [statusPath]: "reserved",
      [amountPath]: amount,
      reservedMoney: { $gte: amount },
    },
    {
      $inc: { reservedMoney: -amount },
      $set: { [statusPath]: "released", [`${path}.updatedAt`]: new Date() },
    },
    { new: true, projection: { money: 1, reservedMoney: 1 } }
  )) as any

  if (updated) {
    void invalidateUserCache(userId)
    const money = Number(updated.money ?? 0)
    const reserved = Number(updated.reservedMoney ?? 0)
    emitToUser(userId, "balance:update", { money, reservedMoney: reserved, availableMoney: money - reserved })
    return {
      moneyBefore: money,
      moneyAfter: money,
      reservedBefore: reserved + amount,
      reservedAfter: reserved,
      availableAfter: money - reserved,
    }
  }

  const current = (await User.findById(userId).select(`money reservedMoney ${statusPath} ${amountPath}`).lean()) as any
  if (current?.balanceReservations?.[referenceId]?.status === "released" && Number(current.balanceReservations[referenceId].amount) === amount) {
    const money = Number(current.money ?? 0)
    const reserved = Number(current.reservedMoney ?? 0)
    return {
      moneyBefore: money,
      moneyAfter: money,
      reservedBefore: reserved,
      reservedAfter: reserved,
      availableAfter: money - reserved,
      idempotent: true,
    }
  }
  return null
}

/**
 * Refund balance — atomic, không cần CAS.
 * Trả về `{ moneyBefore, moneyAfter }` nếu OK, null nếu user không tồn tại.
 */
export async function refundBalance(
  userId: Types.ObjectId | string,
  amount: number
): Promise<BalanceUpdate | null> {
  if (amount <= 0) return null
  const updated = (await User.findOneAndUpdate(
    { _id: userId },
    { $inc: { money: amount } },
    { new: true, projection: { money: 1 } }
  )) as any
  if (!updated) return null
  void invalidateUserCache(userId)
  emitToUser(userId, "balance:update", {
    money: updated.money,
    reservedMoney: Number(updated.reservedMoney ?? 0),
    availableMoney: Number(updated.money ?? 0) - Number(updated.reservedMoney ?? 0),
  })
  return {
    moneyAfter: updated.money,
    moneyBefore: updated.money - amount,
  }
}

/**
 * Ghi LogBalance (best-effort, không throw).
 * Dùng sau mỗi lần deduct/refund.
 */
export function logBalanceChange(input: {
  userId: Types.ObjectId | string
  moneyBefore: number
  moneyAfter: number
  moneyChange: number // âm khi trừ, dương khi cộng
  content: string
  module: string
  orderId?: string
}) {
  LogBalance.create({
    userId: input.userId,
    moneyBefore: input.moneyBefore,
    moneyChange: input.moneyChange,
    moneyAfter: input.moneyAfter,
    content: input.content,
  }).catch((err) =>
    logger.error("LogBalance failed", err, {
      module: input.module,
      orderId: input.orderId,
    })
  )
}

/**
 * Settle a reservation when a provider fulfils only part of a quantity.
 * The held amount is released in full while only `chargeAmount` is debited,
 * atomically preventing another request from spending the released difference.
 */
export async function settleBalanceReservationAtomic(
  userId: Types.ObjectId | string,
  reservedAmount: number,
  chargeAmount: number,
  referenceId: string
): Promise<BalanceReservationUpdate | null> {
  if (
    !Number.isSafeInteger(reservedAmount) ||
    !Number.isSafeInteger(chargeAmount) ||
    reservedAmount < 0 ||
    chargeAmount < 0 ||
    chargeAmount > reservedAmount
  ) return null

  const path = reservationPath(referenceId)
  const statusPath = `${path}.status`
  const amountPath = `${path}.amount`
  const updated = (await User.findOneAndUpdate(
    {
      _id: userId,
      [statusPath]: "reserved",
      [amountPath]: reservedAmount,
      reservedMoney: { $gte: reservedAmount },
      money: { $gte: chargeAmount },
    },
    {
      $inc: { money: -chargeAmount, reservedMoney: -reservedAmount },
      $set: {
        [statusPath]: "consumed",
        [`${path}.chargedAmount`]: chargeAmount,
        [`${path}.updatedAt`]: new Date(),
      },
    },
    { new: true, projection: { money: 1, reservedMoney: 1 } }
  )) as any

  if (updated) {
    void invalidateUserCache(userId)
    const money = Number(updated.money ?? 0)
    const reserved = Number(updated.reservedMoney ?? 0)
    emitToUser(userId, "balance:update", {
      money,
      reservedMoney: reserved,
      availableMoney: money - reserved,
    })
    return {
      moneyBefore: money + chargeAmount,
      moneyAfter: money,
      reservedBefore: reserved + reservedAmount,
      reservedAfter: reserved,
      availableAfter: money - reserved,
    }
  }

  const current = (await User.findById(userId)
    .select(`money reservedMoney ${statusPath} ${amountPath}`)
    .lean()) as any
  const entry = current?.balanceReservations?.[referenceId]
  if (entry?.status === "consumed" && Number(entry.amount) === reservedAmount && Number(entry.chargedAmount) === chargeAmount) {
    const money = Number(current.money ?? 0)
    const reserved = Number(current.reservedMoney ?? 0)
    return {
      moneyBefore: money + chargeAmount,
      moneyAfter: money,
      reservedBefore: reserved,
      reservedAfter: reserved,
      availableAfter: money - reserved,
      idempotent: true,
    }
  }
  return null
}

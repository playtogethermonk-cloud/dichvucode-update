import mongoose from "mongoose"
import { LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { HostingDuration } from "@/models/hosting-duration.model"
import { LegacyVpsPlan, LegacyVpsAddon } from "@/models/legacy-vps.model"
import { getProviderProducts, getProviderBillingCycles } from "@/services/providers/vps-agency.client"
import { escapeRegex } from "@/lib/sanitize"

function pageResult(items: any[], total: number, page: number, limit: number) {
  return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) }
}

function isObjectId(id: string) {
  return mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id
}

function findPackageQuery(id: string | number) {
  const str = String(id).trim()
  const num = Number(str)
  const orConds: any[] = [{ legacyId: str }]
  if (!isNaN(num)) {
    orConds.push({ legacyId: num })
  }
  if (isObjectId(str)) {
    orConds.push({ _id: new mongoose.Types.ObjectId(str) })
  }
  return { $or: orConds }
}

function computeMarkup(base: number, markupPercent = 0, markupFixed = 0): number {
  let res = base
  if (markupPercent > 0) {
    res = res + Math.round((res * markupPercent) / 100)
  }
  if (markupFixed > 0) {
    res = res + markupFixed
  }
  return res
}

export async function listAdminHostingPackages(input: {
  page: number
  limit: number
  keyword?: string
  name?: string
  package_name?: string
}) {
  const filter: any = { "features.serviceType": { $ne: "vps" } }
  const andConditions: any[] = []

  if (input.name && input.name.trim()) {
    andConditions.push({ name: { $regex: input.name.trim(), $options: "i" } })
  }
  if (input.package_name && input.package_name.trim()) {
    const pkgName = input.package_name.trim()
    andConditions.push({
      $or: [
        { "features.packageName": { $regex: pkgName, $options: "i" } },
        { "features.whmPackage": { $regex: pkgName, $options: "i" } },
        { name: { $regex: pkgName, $options: "i" } },
      ],
    })
  }
  if (input.keyword && input.keyword.trim()) {
    const kw = input.keyword.trim()
    andConditions.push({
      $or: [
        { name: { $regex: kw, $options: "i" } },
        { legacyId: { $regex: kw, $options: "i" } },
        { "features.packageName": { $regex: kw, $options: "i" } },
      ],
    })
  }

  if (andConditions.length > 0) {
    filter.$and = andConditions
  }

  const [items, total] = await Promise.all([
    LegacyHostingPackage.find(filter)
      .sort({ active: -1, name: 1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .lean(),
    LegacyHostingPackage.countDocuments(filter),
  ])

  // Count usage in hosting_orders (and hostinginstances as fallback)
  const countMap: Record<string, number> = {}
  try {
    const rawOrders = await mongoose.connection
      .collection("hosting_orders")
      .aggregate([{ $group: { _id: "$packageId", count: { $sum: 1 } } }])
      .toArray()
    for (const c of rawOrders) {
      if (c._id !== undefined && c._id !== null) {
        const key = String(c._id).trim()
        countMap[key] = (countMap[key] || 0) + Number(c.count || 0)
      }
    }
  } catch (err) {
    console.error("Failed to query hosting_orders count:", err)
  }

  try {
    const rawCounts = await mongoose.connection
      .collection("hostinginstances")
      .aggregate([{ $group: { _id: { $ifNull: ["$packageId", "$planId"] }, count: { $sum: 1 } } }])
      .toArray()
    for (const c of rawCounts) {
      if (c._id !== undefined && c._id !== null) {
        const key = String(c._id).trim()
        if (!countMap[key]) {
          countMap[key] = Number(c.count || 0)
        }
      }
    }
  } catch (err) {
    console.error("Failed to query hosting instances count:", err)
  }

  const durationCountMap: Record<string, number> = {}
  try {
    const rawDurations = await HostingDuration.aggregate([
      { $group: { _id: "$packageId", count: { $sum: 1 } } },
    ])
    for (const d of rawDurations) {
      if (d._id !== undefined && d._id !== null) {
        durationCountMap[String(d._id)] = d.count
      }
    }
  } catch (err) {
    console.error("Failed to query hosting durations count:", err)
  }

  const formattedItems = items.map((item: any) => {
    const id = item.legacyId ? String(item.legacyId) : String(item._id)
    const legIdStr = item.legacyId !== undefined && item.legacyId !== null ? String(item.legacyId) : ""
    const objIdStr = String(item._id)
    const usageCount = countMap[legIdStr] || countMap[objIdStr] || 0
    const durationCount = durationCountMap[legIdStr] || durationCountMap[objIdStr] || 0
    const pkgName = item.features?.packageName || item.features?.whmPackage || item.name || ""
    const diskQuota = Number(item.features?.diskQuota || item.diskMb || 1024)
    const bandwidthLimit = String(item.features?.bandwidthLimit || "999999999999990")

    return {
      id,
      _id: String(item._id),
      legacyId: item.legacyId,
      name: item.name,
      package_name: pkgName,
      packageName: pkgName,
      disk_quota: diskQuota,
      diskQuota,
      diskMb: diskQuota,
      bandwidth_limit: bandwidthLimit,
      bandwidthLimit,
      bandwidthGb: item.bandwidthGb ?? 0,
      max_subdomains: item.features?.maxSubdomains || "unlimited",
      maxSubdomains: item.features?.maxSubdomains || "unlimited",
      max_parked_domains: item.features?.maxParkedDomains || "unlimited",
      maxParkedDomains: item.features?.maxParkedDomains || "unlimited",
      max_addon_domains: item.features?.maxAddonDomains || "unlimited",
      maxAddonDomains: item.features?.maxAddonDomains || "unlimited",
      language: item.features?.language || "vi",
      cpanel_module: item.features?.cpanelModule || "jupiter",
      cpanelModule: item.features?.cpanelModule || "jupiter",
      ssl: item.features?.ssl ?? true,
      antiDdos: item.features?.antiDdos ?? true,
      terminal: item.features?.terminal ?? false,
      whmPackage: item.features?.whmPackage || item.features?.packageName || item.name,
      whmServerId: item.features?.whmServerId,
      description: item.description || "",
      status: item.active !== false ? 1 : 0,
      usage_count: usageCount,
      usageCount,
      durationCount,
      price: item.price ?? 0,
      active: item.active !== false,
      features: item.features || {},
    }
  })

  return pageResult(formattedItems, total, input.page, input.limit)
}

export async function getAdminHostingPackageById(id: string) {
  const item: any = await LegacyHostingPackage.findOne(findPackageQuery(id)).lean()
  if (!item) {
    throw new Error(`Không tìm thấy gói hosting với ID: ${id}`)
  }
  const pkgName = item.features?.packageName || item.features?.whmPackage || item.name || ""
  const diskQuota = Number(item.features?.diskQuota || item.diskMb || 1024)
  const bandwidthLimit = String(item.features?.bandwidthLimit || "999999999999990")

  return {
    id: item.legacyId ? String(item.legacyId) : String(item._id),
    _id: String(item._id),
    legacyId: item.legacyId,
    name: item.name,
    package_name: pkgName,
    packageName: pkgName,
    disk_quota: diskQuota,
    diskQuota,
    diskMb: diskQuota,
    bandwidth_limit: bandwidthLimit,
    bandwidthLimit,
    max_subdomains: item.features?.maxSubdomains || "unlimited",
    maxSubdomains: item.features?.maxSubdomains || "unlimited",
    max_parked_domains: item.features?.maxParkedDomains || "unlimited",
    maxParkedDomains: item.features?.maxParkedDomains || "unlimited",
    max_addon_domains: item.features?.maxAddonDomains || "unlimited",
    maxAddonDomains: item.features?.maxAddonDomains || "unlimited",
    language: item.features?.language || "vi",
    cpanel_module: item.features?.cpanelModule || "jupiter",
    cpanelModule: item.features?.cpanelModule || "jupiter",
    whm_package: item.features?.whmPackage || pkgName,
    whmPackage: item.features?.whmPackage || pkgName,
    whm_server_id: item.features?.whmServerId || "",
    whmServerId: item.features?.whmServerId || "",
    ssl: item.features?.ssl ?? true,
    antiDdos: item.features?.antiDdos ?? true,
    terminal: item.features?.terminal ?? false,
    description: item.description || "",
    status: item.active !== false ? 1 : 0,
    price: item.price ?? 0,
    active: item.active !== false,
    features: item.features || {},
  }
}

export async function createAdminHostingPackage(input: any) {
  let legacyId = input.legacyId
  if (!legacyId) {
    const all = await LegacyHostingPackage.find({}, { legacyId: 1 }).lean()
    const numericIds = all
      .map((p: any) => Number(p.legacyId))
      .filter((n: number) => !isNaN(n) && n > 0)
    const nextNum = numericIds.length > 0 ? Math.max(...numericIds) + 1 : 1
    legacyId = String(nextNum)
  }

  const packageName = input.package_name || input.name
  const diskQuota = String(input.disk_quota || input.diskMb || "1024")
  const bandwidthLimit = String(input.bandwidth_limit || "999999999999990")
  const maxSubdomains = String(input.max_subdomains || "unlimited")
  const maxParkedDomains = String(input.max_parked_domains || "unlimited")
  const maxAddonDomains = String(input.max_addon_domains || "unlimited")
  const language = String(input.language || "vi")
  const cpanelModule = String(input.cpanel_module || "jupiter")
  const active = input.status !== undefined ? Number(input.status) === 1 : input.active !== false

  const doc = await LegacyHostingPackage.create({
    legacyId,
    legacySource: input.legacySource || "vnhost.vn",
    name: input.name,
    description: input.description || null,
    price: Number(input.price || 0),
    billingCycle: input.billingCycle || "monthly",
    diskMb: Number(diskQuota) || 1024,
    bandwidthGb: isNaN(Number(bandwidthLimit)) ? null : Math.round(Number(bandwidthLimit) / 1024),
    active,
    features: {
      ...(input.features || {}),
      packageName,
      whmPackage: packageName,
      diskQuota,
      bandwidthLimit,
      maxSubdomains,
      maxParkedDomains,
      maxAddonDomains,
      language,
      cpanelModule,
      provider: "WHM",
      serviceType: "hosting",
    },
  })
  return { id: String(doc._id), legacyId: doc.legacyId }
}

export async function updateAdminHostingPackage(id: string, input: any) {
  const existing: any = await LegacyHostingPackage.findOne(findPackageQuery(id))
  if (!existing) {
    throw new Error(`Không tìm thấy gói hosting với ID: ${id}`)
  }

  const packageName = input.package_name || input.features?.packageName || existing.features?.packageName || existing.name
  const diskQuota = String(input.disk_quota ?? input.features?.diskQuota ?? existing.features?.diskQuota ?? existing.diskMb ?? "1024")
  const bandwidthLimit = String(input.bandwidth_limit ?? input.features?.bandwidthLimit ?? existing.features?.bandwidthLimit ?? "999999999999990")
  const maxSubdomains = String(input.max_subdomains ?? input.features?.maxSubdomains ?? existing.features?.maxSubdomains ?? "unlimited")
  const maxParkedDomains = String(input.max_parked_domains ?? input.features?.maxParkedDomains ?? existing.features?.maxParkedDomains ?? "unlimited")
  const maxAddonDomains = String(input.max_addon_domains ?? input.features?.maxAddonDomains ?? existing.features?.maxAddonDomains ?? "unlimited")
  const language = String(input.language ?? input.features?.language ?? existing.features?.language ?? "vi")
  const cpanelModule = String(input.cpanel_module ?? input.features?.cpanelModule ?? existing.features?.cpanelModule ?? "jupiter")
  const active = input.status !== undefined ? Number(input.status) === 1 : input.active !== undefined ? input.active : existing.active

  existing.name = input.name ?? existing.name
  if (input.description !== undefined) existing.description = input.description
  if (input.price !== undefined) existing.price = Number(input.price)
  existing.diskMb = Number(diskQuota) || existing.diskMb
  existing.active = active

  existing.features = {
    ...(existing.features || {}),
    ...(input.features || {}),
    packageName,
    whmPackage: packageName,
    diskQuota,
    bandwidthLimit,
    maxSubdomains,
    maxParkedDomains,
    maxAddonDomains,
    language,
    cpanelModule,
    provider: "WHM",
    serviceType: "hosting",
  }

  await existing.save()
  return { success: true }
}

export async function toggleAdminHostingPackageStatus(id: string, status: number) {
  const existing = await LegacyHostingPackage.findOne(findPackageQuery(id))
  if (!existing) throw new Error(`Không tìm thấy gói hosting ID: ${id}`)
  existing.active = status === 1
  await existing.save()
  return { success: true, active: existing.active }
}

export async function deleteAdminHostingPackage(id: string) {
  const existing: any = await LegacyHostingPackage.findOne(findPackageQuery(id))
  if (!existing) return { success: true }
  const pkgLegacyId = existing.legacyId
  await LegacyHostingPackage.deleteOne({ _id: existing._id })
  if (pkgLegacyId) {
    await HostingDuration.deleteMany({ packageId: pkgLegacyId })
  }
  return { success: true }
}

export async function listAdminHostingDurations(packageId: string) {
  const pkg: any = await LegacyHostingPackage.findOne(findPackageQuery(packageId)).lean()
  if (!pkg) throw new Error(`Không tìm thấy gói hosting với ID: ${packageId}`)

  const targetId = pkg.legacyId ? String(pkg.legacyId) : String(pkg._id)
  const idsToMatch = new Set<string>()
  if (pkg.legacyId !== undefined && pkg.legacyId !== null) idsToMatch.add(String(pkg.legacyId).trim())
  if (pkg._id) idsToMatch.add(String(pkg._id).trim())
  if (packageId) idsToMatch.add(String(packageId).trim())

  const orQueries: any[] = []
  for (const idStr of idsToMatch) {
    orQueries.push({ packageId: idStr })
    const num = Number(idStr)
    if (!isNaN(num)) {
      orQueries.push({ packageId: num })
    }
  }

  const durations = await HostingDuration.find(
    orQueries.length > 0 ? { $or: orQueries } : { packageId: targetId }
  ).sort({ months: 1 }).lean()

  const formattedDurations = durations.map((d: any) => {
    const months = Math.max(1, Number(d.months) || 1)
    const price = Number(d.price ?? 0)
    const discountPercent = Math.min(100, Math.max(0, Number(d.discountPercent ?? d.discount_percent ?? 0)))
    const finalPrice = Math.max(0, Math.round(price * (1 - discountPercent / 100)))
    const monthlyPrice = Math.round(finalPrice / months)

    return {
      id: String(d._id),
      _id: String(d._id),
      package_id: String(d.packageId),
      packageId: String(d.packageId),
      months,
      price,
      discount_percent: discountPercent,
      discountPercent,
      finalPrice,
      monthlyPrice,
      description: d.description || null,
      status: d.status !== undefined ? Number(d.status) : 1,
    }
  })

  return {
    pkg: {
      id: targetId,
      name: pkg.name,
      package_name: pkg.features?.packageName || pkg.name,
      packageName: pkg.features?.packageName || pkg.name,
    },
    items: formattedDurations,
  }
}

export async function createAdminHostingDuration(input: {
  packageId: string
  months: number
  price: number
  discountPercent?: number
  description?: string
  status?: number
}) {
  const pkg: any = await LegacyHostingPackage.findOne(findPackageQuery(input.packageId)).lean()
  if (!pkg) throw new Error(`Không tìm thấy gói hosting ID: ${input.packageId}`)

  const targetId = pkg.legacyId ? String(pkg.legacyId) : String(pkg._id)
  const doc = await HostingDuration.create({
    packageId: targetId,
    months: Number(input.months),
    price: Number(input.price),
    discountPercent: Number(input.discountPercent ?? 0),
    description: input.description?.trim() || null,
    priceIsMonthly: false,
    status: input.status ?? 1,
  })
  return { id: String(doc._id) }
}

export async function updateAdminHostingDuration(
  id: string,
  input: {
    months?: number
    price?: number
    discountPercent?: number
    description?: string | null
    status?: number
  }
) {
  const doc = await HostingDuration.findById(id)
  if (!doc) throw new Error(`Không tìm thấy thời hạn ID: ${id}`)

  if (input.months !== undefined) doc.months = Number(input.months)
  if (input.price !== undefined) doc.price = Number(input.price)
  if (input.discountPercent !== undefined) doc.discountPercent = Number(input.discountPercent)
  if (input.description !== undefined) doc.description = input.description ? input.description.trim() : null
  if (input.status !== undefined) doc.status = Number(input.status)

  await doc.save()
  return { success: true }
}

export async function toggleAdminHostingDurationStatus(id: string, status: number) {
  const doc = await HostingDuration.findById(id)
  if (!doc) throw new Error(`Không tìm thấy thời hạn ID: ${id}`)
  doc.status = status
  await doc.save()
  return { success: true, status: doc.status }
}

export async function deleteAdminHostingDuration(id: string) {
  await HostingDuration.findByIdAndDelete(id)
  return { success: true }
}

export async function listAdminVpsPlans(input: { page: number; limit: number; keyword?: string; providerSite?: string; status?: string }) {
  const filter: any = {}
  if (input.keyword?.trim()) {
    const rx = { $regex: escapeRegex(input.keyword.trim()), $options: "i" }
    filter.$or = [{ name: rx }, { legacyId: rx }, { providerSite: rx }, { "metadata.site": rx }]
  }
  if (input.providerSite && input.providerSite !== "ALL") {
    const siteVal = input.providerSite.toUpperCase()
    const siteCond = [{ providerSite: siteVal }, { "metadata.site": siteVal }]
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: siteCond }]
      delete filter.$or
    } else {
      filter.$or = siteCond
    }
  }
  if (input.status && input.status !== "ALL") {
    filter.status = input.status === "1" ? "active" : input.status === "0" ? "suspended" : input.status
  }
  const [items, total] = await Promise.all([
    LegacyVpsPlan.find(filter).sort({ status: 1, name: 1 }).skip((input.page - 1) * input.limit).limit(input.limit).lean(),
    LegacyVpsPlan.countDocuments(filter),
  ])
  return pageResult(
    items.map((item: any) => {
      const origMonthly = item.metadata?.pricing?.monthly?.amount ?? item.metadata?.pricing?.monthly ?? item.sourcePrice ?? 0
      const planPrice = Number(item.price || 0)
      const metaSaleMonthly = item.metadata?.price?.monthly?.amount ?? item.metadata?.price?.monthly
      const saleMonthly = planPrice > 0 ? planPrice : (metaSaleMonthly ?? origMonthly)
      const origAmount = typeof origMonthly === "object" && origMonthly !== null ? Number((origMonthly as any).amount ?? 0) : Number(origMonthly || 0)
      const saleAmount = typeof saleMonthly === "object" && saleMonthly !== null ? Number((saleMonthly as any).amount ?? 0) : Number(saleMonthly || 0)
      return {
        ...item,
        id: String(item._id),
        site: item.providerSite || item.metadata?.site || "N/A",
        sourcePrice: origAmount,
        price: saleAmount || origAmount,
      }
    }),
    total,
    input.page,
    input.limit
  )
}

export async function getAdminVpsPlanById(id: string) {
  const query = isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { $or: [{ legacyId: id }, { providerProductId: id }] }
  const plan = await LegacyVpsPlan.findOne(query).lean()
  if (!plan) throw new Error(`Không tìm thấy gói VPS với ID: ${id}`)

  const meta = ((plan.metadata || {}) as any)
  let originalPricing: Record<string, any> = {}
  if (meta.pricing && typeof meta.pricing === "object") {
    originalPricing = meta.pricing
  } else if (meta.detail) {
    try {
      const parsed = typeof meta.detail === "string" ? JSON.parse(meta.detail) : meta.detail
      if (parsed?.pricing) originalPricing = parsed.pricing
    } catch {}
  } else if ((plan as any).providerProduct?.pricing) {
    originalPricing = (plan as any).providerProduct.pricing
  }

  const metaPrice = meta.price || meta.prices
  const hasMetaPrice = metaPrice && typeof metaPrice === "object" && Object.keys(metaPrice).length > 0
  const markupPercent = Number(meta.markupPercent ?? 0)
  const markupFixed = Number(meta.markupFixed ?? 0)
  const hasMarkup = markupPercent > 0 || markupFixed > 0
  const origMonthly = originalPricing.monthly
  const origMonthlyAmount = typeof origMonthly === "object" && origMonthly !== null ? Number(origMonthly.amount ?? 0) : Number(origMonthly || plan.sourcePrice || 0)
  const currentPlanPrice = Number(plan.price || 0)
  const ratio = (currentPlanPrice > 0 && origMonthlyAmount > 0) ? (currentPlanPrice / origMonthlyAmount) : 1

  const salePricing: Record<string, any> = hasMetaPrice ? metaPrice : {}
  const rawCycles = Array.from(new Set([...Object.keys(originalPricing), ...Object.keys(salePricing)]))
  const allCycles = rawCycles.filter((c) => c !== "semiannually" || !rawCycles.includes("semi_annually"))
  const pricingFormatted: Record<string, { billing_cycle: string; amount: number }> = {}
  const saleFormatted: Record<string, { billing_cycle: string; amount: number }> = {}

  const CYCLE_LABELS: Record<string, string> = {
    monthly: "1 Tháng",
    twomonthly: "2 Tháng",
    quarterly: "3 Tháng",
    semi_annually: "6 Tháng",
    semiannually: "6 Tháng",
    annually: "1 Năm",
    biennially: "2 Năm",
    triennially: "3 Năm",
  }

  for (const cycle of allCycles) {
    const orig = originalPricing[cycle]
    const origAmount = typeof orig === "object" && orig !== null ? Number(orig.amount ?? 0) : Number(orig ?? 0)
    const origCycle = (typeof orig === "object" && orig?.billing_cycle) ? orig.billing_cycle : (CYCLE_LABELS[cycle] || cycle)

    let s = salePricing[cycle]
    if (s === undefined) {
      if (cycle === "semi_annually") s = salePricing["semiannually"]
      else if (cycle === "semiannually") s = salePricing["semi_annually"]
    }

    let sAmount: number
    if (cycle === "monthly" && currentPlanPrice > 0) {
      if (s !== undefined && s !== null) {
        const sVal = typeof s === "object" && s !== null ? Number(s.amount ?? 0) : Number(s ?? 0)
        sAmount = (sVal === origAmount && currentPlanPrice !== origAmount) ? currentPlanPrice : sVal
      } else {
        sAmount = currentPlanPrice
      }
    } else if (s !== undefined && s !== null) {
      const sVal = typeof s === "object" && s !== null ? Number(s.amount ?? 0) : Number(s ?? 0)
      if (sVal === origAmount && ratio > 1) {
        sAmount = Math.round(origAmount * ratio)
      } else if (sVal === origAmount && hasMarkup) {
        sAmount = computeMarkup(origAmount, markupPercent, markupFixed)
      } else {
        sAmount = sVal
      }
    } else if (hasMarkup) {
      sAmount = computeMarkup(origAmount, markupPercent, markupFixed)
    } else if (ratio > 1) {
      sAmount = Math.round(origAmount * ratio)
    } else if (cycle === "monthly" && currentPlanPrice > 0) {
      sAmount = currentPlanPrice
    } else {
      sAmount = origAmount
    }

    const sCycleRaw = (typeof s === "object" && s?.billing_cycle) ? s.billing_cycle : origCycle
    const sCycle = CYCLE_LABELS[sCycleRaw] || sCycleRaw

    pricingFormatted[cycle] = { billing_cycle: origCycle, amount: origAmount }
    saleFormatted[cycle] = { billing_cycle: sCycle, amount: sAmount }
  }

  if (Object.keys(pricingFormatted).length === 0) {
    pricingFormatted["monthly"] = { billing_cycle: "1 Tháng", amount: plan.sourcePrice ?? 0 }
    saleFormatted["monthly"] = { billing_cycle: "1 Tháng", amount: plan.price ?? 0 }
  }

  return {
    id: String(plan._id),
    legacyId: plan.legacyId,
    name: plan.name,
    site: plan.providerSite || meta.site || "N/A",
    status: plan.status === "active" || (plan.status as any) === "1" ? "1" : "0",
    created_at: plan.createdAt ? plan.createdAt.toISOString() : new Date().toISOString(),
    updated_at: plan.updatedAt ? plan.updatedAt.toISOString() : new Date().toISOString(),
    pricing: pricingFormatted,
    sale: saleFormatted,
    row: {
      id: String(plan._id),
      legacyId: plan.legacyId,
      name: plan.name,
      site: plan.providerSite || meta.site || "N/A",
      status: plan.status === "active" || (plan.status as any) === "1" ? 1 : 0,
      created_at: plan.createdAt,
      updated_at: plan.updatedAt,
    },
  }
}

export async function updateAdminVpsPlanPricing(
  id: string,
  input: {
    prices?: Record<string, string | number>
    status?: string
    name?: string
  }
) {
  const query = isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { $or: [{ legacyId: id }, { providerProductId: id }] }
  const plan = await LegacyVpsPlan.findOne(query)
  if (!plan) throw new Error(`Không tìm thấy gói VPS với ID: ${id}`)

  if (input.name) plan.name = input.name
  if (input.status !== undefined) {
    plan.status = (input.status === "1" || input.status === "active") ? "active" : "suspended"
    plan.visible = plan.status === "active"
  }

  if (input.prices) {
    if (!plan.metadata) plan.metadata = {}
    const currentPrice = ((plan.metadata as any).price || {}) as Record<string, any>
    const currentPricing = ((plan.metadata as any).pricing || {}) as Record<string, any>

    for (const [k, v] of Object.entries(input.prices)) {
      const numVal = Number(v)
      if (currentPrice[k] && typeof currentPrice[k] === "object") {
        currentPrice[k].amount = numVal
      } else {
        const cycleName = currentPricing[k]?.billing_cycle || k
        currentPrice[k] = { billing_cycle: cycleName, amount: numVal }
      }
      if (k === "semi_annually") {
        currentPrice["semiannually"] = { billing_cycle: currentPrice[k].billing_cycle, amount: numVal }
      } else if (k === "semiannually") {
        currentPrice["semi_annually"] = { billing_cycle: currentPrice[k].billing_cycle, amount: numVal }
      }
    }
    ;(plan.metadata as any).price = currentPrice
    ;(plan.metadata as any).prices = currentPrice
    const monthlyAmt = Number(input.prices.monthly ?? Object.values(input.prices)[0] ?? plan.price)
    if (!Number.isNaN(monthlyAmt)) {
      plan.price = monthlyAmt
    }
    plan.markModified("metadata")
  }

  await plan.save()
  return { id: String(plan._id) }
}

export async function toggleAdminVpsPlanStatus(id: string, status: "active" | "suspended" | "cancelled") {
  const query = isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { $or: [{ legacyId: id }, { providerProductId: id }] }
  const plan = await LegacyVpsPlan.findOne(query)
  if (!plan) throw new Error(`Không tìm thấy gói VPS với ID: ${id}`)
  plan.status = status
  plan.visible = status === "active"
  await plan.save()
  return { id: String(plan._id), status: plan.status }
}

export async function createAdminVpsPlan(input: any) {
  const doc = await LegacyVpsPlan.create({ ...input, legacySource: input.legacySource || "vnhost.vn", batchId: input.batchId || "admin" })
  return { id: String(doc._id) }
}

export async function updateAdminVpsPlan(id: string, input: any) {
  const query = isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { $or: [{ legacyId: id }, { providerProductId: id }] }
  await LegacyVpsPlan.findOneAndUpdate(query, input, { runValidators: true })
}

export async function deleteAdminVpsPlan(id: string) {
  const query = isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { $or: [{ legacyId: id }, { providerProductId: id }] }
  await LegacyVpsPlan.findOneAndDelete(query)
}

export async function deleteAdminVpsPlansBatch(ids: string[]) {
  if (!ids || !ids.length) return { deletedCount: 0 }
  const objectIds = ids.filter(isObjectId).map((id) => new mongoose.Types.ObjectId(id))
  const stringIds = ids.filter((id) => !isObjectId(id))
  const orConds: any[] = []
  if (objectIds.length) {
    orConds.push({ _id: { $in: objectIds } })
  }
  if (stringIds.length) {
    orConds.push({ legacyId: { $in: stringIds } }, { providerProductId: { $in: stringIds } })
  }
  if (!orConds.length) return { deletedCount: 0 }
  const result = await LegacyVpsPlan.deleteMany({ $or: orConds })
  return { deletedCount: result.deletedCount || 0 }
}

function extractProducts(payload: any, type: "vps" | "addon_vps" = "vps"): any[] {
  const found: any[] = []
  const seen = new Set<any>()

  const collect = (value: any) => {
    if (!value || typeof value !== "object" || seen.has(value)) return
    seen.add(value)
    const pid = value.product_id ?? value.productId ?? value.id
    if (pid !== undefined && value.name) {
      found.push(value)
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) collect(item)
    } else {
      for (const [k, child] of Object.entries(value)) {
        if (k !== "limit-os") collect(child)
      }
    }
  }

  const walk = (value: any) => {
    if (!value || typeof value !== "object" || seen.has(value)) return
    seen.add(value)
    if (Array.isArray(value)) {
      for (const item of value) walk(item)
      return
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === type) {
        collect(child)
      } else {
        walk(child)
      }
    }
  }

  walk(payload)
  if (found.length === 0) {
    seen.clear()
    collect(payload)
  }

  const map = new Map<string, any>()
  for (const item of found) {
    const id = String(item.product_id ?? item.productId ?? item.id)
    if (id && !map.has(id)) {
      map.set(id, item)
    }
  }
  return Array.from(map.values())
}

export async function fetchProviderVpsCatalog(site: string) {
  const payload = await getProviderProducts(site)
  return extractProducts(payload, "vps")
}

function slugifyPlan(text: string): string {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
}

export async function addOrSyncProviderVpsPlan(input: {
  site: string
  productId: string
  markupPercent?: number
  markupFixed?: number
}) {
  const products = await fetchProviderVpsCatalog(input.site)
  const product = products.find((p: any) => String(p.product_id ?? p.productId ?? p.id) === String(input.productId))
  if (!product) {
    throw new Error(`Không tìm thấy product ID ${input.productId} từ ${input.site}`)
  }

  const legacyId = `${input.site.toLowerCase()}-${input.productId}`
  const rawMonthly = product.pricing?.monthly?.amount ?? product.pricing?.monthly ?? product.price ?? product.monthly_price ?? 0
  const basePrice = typeof rawMonthly === "object" && rawMonthly !== null ? Number((rawMonthly as any).amount ?? 0) : Number(rawMonthly)
  const markupPercent = Number(input.markupPercent ?? 0)
  const markupFixed = Number(input.markupFixed ?? 0)

  let markedPrice = basePrice
  if (markupFixed > 0) {
    markedPrice = basePrice + markupFixed
  } else if (markupPercent !== 0) {
    markedPrice = basePrice * (1 + markupPercent / 100)
  }
  markedPrice = Math.max(0, Math.round(markedPrice))

  const ramMb = product.ram ? (Number(product.ram) < 64 ? Number(product.ram) * 1024 : Number(product.ram)) : null
  const storageGb = product.disk ? Number(product.disk) : null
  const bandwidthGb = product.bandwidth ? (typeof product.bandwidth === "number" ? product.bandwidth : Number(String(product.bandwidth).match(/\d+/)?.[0] ?? 0)) : null

  const pidNum = Number(input.productId)
  const providerSite = input.site.toUpperCase()

  let providerId: mongoose.Types.ObjectId | null = null
  try {
    const providerDoc = await mongoose.connection.collection("vpsproviders").findOne({
      $or: [
        { slug: input.site.toLowerCase() },
        { "metadata.site": providerSite },
      ],
    })
    if (providerDoc?._id) {
      providerId = new mongoose.Types.ObjectId(String(providerDoc._id))
    }
  } catch {}

  const existing = await LegacyVpsPlan.findOne({
    $or: [
      { legacyId },
      { providerSite: input.site, providerProductId: String(input.productId) },
      { providerSite, providerProductId: String(input.productId) },
      { "metadata.site": input.site, "metadata.product_id": isNaN(pidNum) ? input.productId : pidNum },
      { "metadata.site": providerSite, "metadata.product_id": isNaN(pidNum) ? input.productId : pidNum },
      { "metadata.site": input.site, "metadata.product_id": String(input.productId) },
      { "metadata.site": providerSite, "metadata.product_id": String(input.productId) },
    ],
  })

  if (existing) {
    existing.name = product.name || existing.name
    existing.cpuCores = product.cpu ? Number(product.cpu) : existing.cpuCores
    existing.ramMb = ramMb ?? existing.ramMb
    existing.storageGb = storageGb ?? existing.storageGb
    existing.bandwidthGb = bandwidthGb ?? existing.bandwidthGb
    existing.sourcePrice = basePrice
    const existingMetaPrice = (existing.metadata as any)?.price || (existing.metadata as any)?.prices
    let computedSalePricing = existingMetaPrice
    if (!computedSalePricing && product.pricing && typeof product.pricing === "object") {
      computedSalePricing = {}
      for (const [cycle, cycleData] of Object.entries(product.pricing as Record<string, any>)) {
        const base = Number(cycleData?.amount ?? 0)
        computedSalePricing[cycle] = {
          billing_cycle: cycleData?.billing_cycle || cycle,
          amount: computeMarkup(base, markupPercent, markupFixed),
        }
      }
    }

    existing.price = markedPrice
    existing.providerSite = input.site
    existing.providerProductId = String(input.productId)
    existing.providerProduct = product
    existing.metadata = {
      ...(existing.metadata || {}),
      pricing: product.pricing,
      price: computedSalePricing,
      prices: computedSalePricing,
      markupPercent,
      markupFixed,
      site: input.site,
      product_id: isNaN(pidNum) ? input.productId : pidNum,
    }
    existing.visible = true
    if (!existing.providerId && providerId) {
      existing.providerId = providerId
    }
    if (!existing.slug) {
      existing.slug = slugifyPlan(`${input.site.toLowerCase()}-${input.productId}-${product.name || "vps"}`)
    }
    if (!existing.batchId) {
      existing.batchId = `sync-${input.site.toLowerCase()}`
    }
    await existing.save()
    return { id: String(existing._id), action: "updated" }
  }

  const initialSalePricing: Record<string, any> = {}
  if (product.pricing && typeof product.pricing === "object") {
    for (const [cycle, cycleData] of Object.entries(product.pricing as Record<string, any>)) {
      const base = Number(cycleData?.amount ?? 0)
      initialSalePricing[cycle] = {
        billing_cycle: cycleData?.billing_cycle || cycle,
        amount: computeMarkup(base, markupPercent, markupFixed),
      }
    }
  }

  const planSlug = slugifyPlan(`${input.site.toLowerCase()}-${input.productId}-${product.name || "vps"}`)
  const doc = await LegacyVpsPlan.create({
    legacyId,
    legacySource: "vnhost.vn",
    providerId: providerId ?? undefined,
    slug: planSlug,
    name: product.name,
    cpuCores: product.cpu ? Number(product.cpu) : null,
    ramMb,
    storageGb,
    bandwidthGb,
    price: markedPrice,
    sourcePrice: basePrice,
    billingCycle: "monthly",
    status: "active",
    providerSite: input.site,
    providerProductId: String(input.productId),
    providerProduct: product,
    metadata: {
      pricing: product.pricing,
      price: initialSalePricing,
      prices: initialSalePricing,
      markupPercent,
      markupFixed,
      site: input.site,
      product_id: isNaN(pidNum) ? input.productId : pidNum,
    },
    batchId: `sync-${input.site.toLowerCase()}`,
    visible: true,
  })

  return { id: String(doc._id), action: "created" }
}

export async function syncProviderVpsPlans(input: {
  site: string
  markupPercent?: number
  markupFixed?: number
}) {
  const products = await fetchProviderVpsCatalog(input.site)
  const results = []
  for (const product of products) {
    const pid = String(product.product_id ?? product.productId ?? product.id)
    if (!pid) continue
    try {
      const res = await addOrSyncProviderVpsPlan({
        site: input.site,
        productId: pid,
        markupPercent: input.markupPercent,
        markupFixed: input.markupFixed,
      })
      results.push({ productId: pid, ...res })
    } catch (e: any) {
      results.push({ productId: pid, error: e.message })
    }
  }
  return { total: products.length, processed: results.length, details: results }
}

export async function listAdminVpsAddons(input: {
  page: number
  limit: number
  keyword?: string
  site?: string
}) {
  const filter: any = {}
  if (input.site && input.site !== "ALL") {
    filter.site = input.site.toUpperCase()
  }
  if (input.keyword?.trim()) {
    const rx = new RegExp(escapeRegex(input.keyword.trim()), "i")
    filter.$or = [{ name: rx }, { productId: rx }, { typeAddon: rx }, { site: rx }]
  }

  const [items, total] = await Promise.all([
    LegacyVpsAddon.find(filter)
      .sort({ site: 1, typeAddon: 1, name: 1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .lean(),
    LegacyVpsAddon.countDocuments(filter),
  ])

  return pageResult(
    items.map((item: any) => {
      const origMonthly = (item.metadata as any)?.originalItem?.pricing?.monthly?.amount ?? (item.metadata as any)?.originalItem?.pricing?.monthly ?? item.sourcePrice ?? item.price ?? 0
      const saleMonthly = item.pricing?.monthly?.amount ?? item.pricing?.monthly ?? item.price ?? origMonthly
      const origAmount = typeof origMonthly === "object" && origMonthly !== null ? Number((origMonthly as any).amount ?? 0) : Number(origMonthly || 0)
      const saleAmount = typeof saleMonthly === "object" && saleMonthly !== null ? Number((saleMonthly as any).amount ?? 0) : Number(saleMonthly || 0)
      return {
        ...item,
        id: String(item._id),
        sourcePrice: origAmount,
        price: saleAmount || origAmount,
      }
    }),
    total,
    input.page,
    input.limit
  )
}

export async function getAdminVpsAddonById(id: string) {
  const query = isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { $or: [{ legacyId: id }, { productId: id }] }
  const addon = await LegacyVpsAddon.findOne(query).lean()
  if (!addon) throw new Error(`Không tìm thấy addon với ID: ${id}`)

  const originalPricing = (addon.metadata as any)?.originalItem?.pricing || {}
  const salePricing = (addon.pricing && typeof addon.pricing === "object") ? addon.pricing : {}

  const allCycles = Array.from(new Set([...Object.keys(originalPricing), ...Object.keys(salePricing)]))
  const pricingFormatted: Record<string, { billing_cycle: string; amount: number }> = {}
  const saleFormatted: Record<string, { billing_cycle: string; amount: number }> = {}

  for (const cycle of allCycles) {
    const orig = originalPricing[cycle]
    const origAmount = typeof orig === "object" && orig !== null ? Number(orig.amount ?? 0) : Number(orig ?? 0)
    const origCycle = (typeof orig === "object" && orig?.billing_cycle) ? orig.billing_cycle : cycle

    const s = salePricing[cycle]
    const sAmount = typeof s === "object" && s !== null ? Number(s.amount ?? 0) : (typeof s === "number" ? s : origAmount)
    const sCycle = (typeof s === "object" && s?.billing_cycle) ? s.billing_cycle : origCycle

    pricingFormatted[cycle] = { billing_cycle: origCycle, amount: origAmount }
    saleFormatted[cycle] = { billing_cycle: sCycle, amount: sAmount }
  }

  if (Object.keys(pricingFormatted).length === 0) {
    pricingFormatted["monthly"] = { billing_cycle: "1 Tháng", amount: addon.sourcePrice ?? 0 }
    saleFormatted["monthly"] = { billing_cycle: "1 Tháng", amount: addon.price ?? 0 }
  }

  return {
    id: String(addon._id),
    productId: addon.productId,
    legacyId: addon.legacyId,
    name: addon.name,
    site: addon.site,
    typeAddon: addon.typeAddon,
    status: addon.status === "active" || addon.status === "1" ? "1" : "0",
    created_at: addon.createdAt ? addon.createdAt.toISOString() : new Date().toISOString(),
    updated_at: addon.updatedAt ? addon.updatedAt.toISOString() : new Date().toISOString(),
    pricing: pricingFormatted,
    sale: saleFormatted,
    row: {
      id: String(addon._id),
      productId: addon.productId,
      name: addon.name,
      site: addon.site,
      type_addon: addon.typeAddon,
      status: addon.status === "active" || addon.status === "1" ? 1 : 0,
      created_at: addon.createdAt,
      updated_at: addon.updatedAt,
    },
  }
}

export async function updateAdminVpsAddon(
  id: string,
  input: {
    name?: string
    price?: number
    pricing?: Record<string, any>
    prices?: Record<string, string | number>
    status?: string
  }
) {
  const query = isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { $or: [{ legacyId: id }, { productId: id }] }
  const addon = await LegacyVpsAddon.findOne(query)
  if (!addon) throw new Error(`Không tìm thấy addon với ID: ${id}`)
  if (input.name !== undefined) addon.name = input.name
  if (input.price !== undefined) addon.price = input.price
  if (input.pricing !== undefined) addon.pricing = input.pricing
  if (input.prices !== undefined) {
    const current = (addon.pricing && typeof addon.pricing === "object") ? { ...addon.pricing } : {}
    for (const [k, v] of Object.entries(input.prices)) {
      const numVal = Number(v)
      if (current[k] && typeof current[k] === "object") {
        current[k].amount = numVal
      } else {
        current[k] = { billing_cycle: k, amount: numVal }
      }
    }
    addon.pricing = current
    const monthlyAmt = Number(input.prices.monthly ?? Object.values(input.prices)[0] ?? addon.price)
    if (!Number.isNaN(monthlyAmt)) {
      addon.price = monthlyAmt
    }
    addon.markModified("pricing")
  }
  if (input.status !== undefined) {
    addon.status = input.status === "1" || input.status === "active" ? "active" : "suspended"
  }
  await addon.save()
  return { id: String(addon._id) }
}

export async function deleteAdminVpsAddon(id: string) {
  const query = isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { $or: [{ legacyId: id }, { productId: id }] }
  const addon = await LegacyVpsAddon.findOneAndDelete(query)
  if (!addon) throw new Error(`Không tìm thấy addon với ID: ${id}`)
  return { id: String(addon._id) }
}

export async function deleteAdminVpsAddonsBatch(ids: string[]) {
  if (!ids || !ids.length) return { deletedCount: 0 }
  const objectIds = ids.filter(isObjectId).map((id) => new mongoose.Types.ObjectId(id))
  const stringIds = ids.filter((id) => !isObjectId(id))
  const orConds: any[] = []
  if (objectIds.length) {
    orConds.push({ _id: { $in: objectIds } })
  }
  if (stringIds.length) {
    orConds.push({ legacyId: { $in: stringIds } }, { productId: { $in: stringIds } })
  }
  if (!orConds.length) return { deletedCount: 0 }
  const result = await LegacyVpsAddon.deleteMany({ $or: orConds })
  return { deletedCount: result.deletedCount || 0 }
}

export async function syncProviderVpsAddons(input: {
  site: string
  markupPercent?: number
  markupFixed?: number
}) {
  const payload = await getProviderProducts(input.site)
  const items = extractProducts(payload, "addon_vps")
  const results: any[] = []
  const markupPercent = Number(input.markupPercent ?? 0)
  const markupFixed = Number(input.markupFixed ?? 0)

  for (const item of items) {
    const pid = String(item.product_id ?? item.productId ?? item.id)
    if (!pid) continue

    const rawMonthly = item.pricing?.monthly?.amount ?? item.pricing?.monthly ?? item.price ?? item.monthly_price ?? 0
    const basePrice = typeof rawMonthly === "object" && rawMonthly !== null ? Number((rawMonthly as any).amount ?? 0) : Number(rawMonthly)

    let markedPrice = basePrice
    if (markupFixed > 0) {
      markedPrice = basePrice + markupFixed
    } else if (markupPercent !== 0) {
      markedPrice = basePrice * (1 + markupPercent / 100)
    }
    markedPrice = Math.max(0, Math.round(markedPrice))

    const updatedPricing: Record<string, any> = {}
    if (item.pricing && typeof item.pricing === "object") {
      for (const [cycle, cData] of Object.entries(item.pricing)) {
        const cycleObj = (typeof cData === "object" && cData !== null) ? { ...cData as any } : { amount: cData }
        const cAmount = Number(cycleObj.amount || 0)
        let cMarked = cAmount
        if (markupFixed > 0) {
          cMarked = cAmount + markupFixed
        } else if (markupPercent !== 0) {
          cMarked = cAmount * (1 + markupPercent / 100)
        }
        cycleObj.amount = Math.max(0, Math.round(cMarked))
        updatedPricing[cycle] = cycleObj
      }
    }

    const existing = await LegacyVpsAddon.findOne({
      site: input.site.toUpperCase(),
      productId: pid,
    })

    if (existing) {
      existing.name = item.name || existing.name
      existing.typeAddon = item.type_addon || existing.typeAddon
      existing.pricing = Object.keys(updatedPricing).length ? updatedPricing : existing.pricing
      existing.price = markedPrice || existing.price
      existing.sourcePrice = basePrice || existing.sourcePrice
      existing.cpu = Number(item.cpu || 0)
      existing.ram = Number(item.ram || 0)
      existing.disk = Number(item.disk || 0)
      existing.metadata = { ...(existing.metadata || {}), markupPercent, markupFixed, originalItem: item }
      await existing.save()
      results.push({ productId: pid, action: "updated" })
    } else {
      const doc = await LegacyVpsAddon.create({
        legacyId: `${input.site.toLowerCase()}-${pid}`,
        legacySource: "vnhost.vn",
        batchId: `sync-addon-${input.site.toLowerCase()}`,
        productId: pid,
        name: item.name || `Addon ${pid}`,
        typeAddon: item.type_addon || "",
        site: input.site.toUpperCase(),
        pricing: updatedPricing,
        price: markedPrice,
        sourcePrice: basePrice,
        cpu: Number(item.cpu || 0),
        ram: Number(item.ram || 0),
        disk: Number(item.disk || 0),
        status: "active",
        metadata: { markupPercent, markupFixed, originalItem: item },
      })
      results.push({ productId: pid, action: "created", id: String(doc._id) })
    }
  }

  return { total: items.length, processed: results.length, details: results }
}



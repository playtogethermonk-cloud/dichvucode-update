export interface VpsPricingCycle {
  billing_cycle: string
  label: string
  months: number
  amount: number
}

export interface VpsPlanDetail {
  id: number
  legacyId: string
  mongoId?: string
  legacyMongoIds?: string[]
  providerProductId?: number | string
  slug?: string
  name: string
  badge?: string
  popular?: boolean
  site: "CLOUDNEST" | "VNCLOUD" | "H2CLOUD"
  cpu: number
  ram: number // GB
  disk: number // GB
  diskType: string
  bandwidth: string
  networkPort: string
  ipv4: number
  backup: string
  uptime: string
  support: string
  description: string
  pricing: Record<string, VpsPricingCycle>
  monthlyPrice: number
}

export interface VpsOsOption {
  id: string
  name: string
  image: string
  family: "windows" | "ubuntu" | "debian" | "centos" | "almalinux" | "linux"
}

export interface VpsAddonConfig {
  key: "cpu" | "ram" | "disk"
  label: string
  unit: string
  step: number
  max: number
  monthlyPricePerUnit: number
}

export const BILLING_CYCLE_ORDER = [
  "monthly",
  "twomonthly",
  "quarterly",
  "semiannually",
  "annually",
  "biennially",
  "triennially",
] as const

export const BILLING_CYCLE_LABELS: Record<string, { label: string; months: number; badge?: string }> = {
  monthly: { label: "1 Tháng", months: 1 },
  twomonthly: { label: "2 Tháng", months: 2 },
  quarterly: { label: "3 Tháng", months: 3 },
  semiannually: { label: "6 Tháng", months: 6 },
  annually: { label: "1 Năm", months: 12 },
  biennially: { label: "2 Năm", months: 24, badge: "Tiết kiệm" },
  triennially: { label: "3 Năm", months: 36 },
}

export const CLOUDNEST_VPS_PLANS: VpsPlanDetail[] = [
  {
    id: 25,
    legacyId: "cloudnest-494",
    legacyMongoIds: ["6acfb50d8b93709de5e19616", "25"],
    mongoId: "6ae076a752af28c6e0a7dd70",
    providerProductId: 494,
    slug: "vps-25-vps-1-1-20",
    name: "VPS 1-1-20",
    badge: "Cơ bản",
    site: "CLOUDNEST",
    cpu: 1,
    ram: 1,
    disk: 20,
    diskType: "SSD NVMe U.2 – vSAN",
    bandwidth: "200Mb/10Mb",
    networkPort: "1 Gbps",
    ipv4: 1,
    backup: "Tự động định kỳ",
    uptime: "99.9% SLA",
    support: "24/7/365 Kỹ thuật",
    description: "Gói VPS nhập môn tối ưu chi phí, hoàn hảo cho web cá nhân, blog, VPN hoặc bot nhỏ.",
    monthlyPrice: 60000,
    pricing: {
      monthly: { billing_cycle: "monthly", label: "1 Tháng", months: 1, amount: 60000 },
      twomonthly: { billing_cycle: "twomonthly", label: "2 Tháng", months: 2, amount: 120000 },
      quarterly: { billing_cycle: "quarterly", label: "3 Tháng", months: 3, amount: 180000 },
      semiannually: { billing_cycle: "semiannually", label: "6 Tháng", months: 6, amount: 360000 },
      annually: { billing_cycle: "annually", label: "1 Năm", months: 12, amount: 720000 },
      biennially: { billing_cycle: "biennially", label: "2 Năm", months: 24, amount: 1440000 },
      triennially: { billing_cycle: "triennially", label: "3 Năm", months: 36, amount: 2160000 },
    },
  },
  {
    id: 26,
    legacyId: "cloudnest-485",
    legacyMongoIds: ["6acfb50d8b93709de5e19617", "26"],
    mongoId: "6ae076a752af28c6e0a7dd75",
    providerProductId: 485,
    slug: "vps-26-vps-1-2-20",
    name: "VPS 1-2-20",
    badge: "Tiết kiệm",
    site: "CLOUDNEST",
    cpu: 1,
    ram: 2,
    disk: 20,
    diskType: "SSD NVMe U.2 – vSAN",
    bandwidth: "200Mb/10Mb",
    networkPort: "1 Gbps",
    ipv4: 1,
    backup: "Tự động định kỳ",
    uptime: "99.9% SLA",
    support: "24/7/365 Kỹ thuật",
    description: "Gấp đôi RAM với chi phí cực rẻ, chạy mượt WordPress, NodeJS app và database nhẹ.",
    monthlyPrice: 60000,
    pricing: {
      monthly: { billing_cycle: "monthly", label: "1 Tháng", months: 1, amount: 60000 },
      twomonthly: { billing_cycle: "twomonthly", label: "2 Tháng", months: 2, amount: 120000 },
      quarterly: { billing_cycle: "quarterly", label: "3 Tháng", months: 3, amount: 180000 },
      semiannually: { billing_cycle: "semiannually", label: "6 Tháng", months: 6, amount: 360000 },
      annually: { billing_cycle: "annually", label: "1 Năm", months: 12, amount: 720000 },
      biennially: { billing_cycle: "biennially", label: "2 Năm", months: 24, amount: 1440000 },
      triennially: { billing_cycle: "triennially", label: "3 Năm", months: 36, amount: 2160000 },
    },
  },
  {
    id: 27,
    legacyId: "cloudnest-487",
    legacyMongoIds: ["6acfb50d8b93709de5e19618", "27"],
    mongoId: "6ae076a852af28c6e0a7dd7a",
    providerProductId: 487,
    slug: "vps-27-vps-2-2-20",
    name: "VPS 2-2-20",
    badge: "Đa nhiệm",
    site: "CLOUDNEST",
    cpu: 2,
    ram: 2,
    disk: 20,
    diskType: "SSD NVMe U.2 – vSAN",
    bandwidth: "200Mb/10Mb",
    networkPort: "1 Gbps",
    ipv4: 1,
    backup: "Tự động định kỳ",
    uptime: "99.9% SLA",
    support: "24/7/365 Kỹ thuật",
    description: "2 vCPU xử lý tác vụ song song mượt mà, build tool và chạy dịch vụ ổn định.",
    monthlyPrice: 90000,
    pricing: {
      monthly: { billing_cycle: "monthly", label: "1 Tháng", months: 1, amount: 90000 },
      twomonthly: { billing_cycle: "twomonthly", label: "2 Tháng", months: 2, amount: 180000 },
      quarterly: { billing_cycle: "quarterly", label: "3 Tháng", months: 3, amount: 270000 },
      semiannually: { billing_cycle: "semiannually", label: "6 Tháng", months: 6, amount: 540000 },
      annually: { billing_cycle: "annually", label: "1 Năm", months: 12, amount: 1080000 },
      biennially: { billing_cycle: "biennially", label: "2 Năm", months: 24, amount: 2160000 },
      triennially: { billing_cycle: "triennially", label: "3 Năm", months: 36, amount: 3240000 },
    },
  },
  {
    id: 28,
    legacyId: "cloudnest-488",
    legacyMongoIds: ["6acfb50d8b93709de5e19619", "28"],
    mongoId: "6ae076a852af28c6e0a7dd7f",
    providerProductId: 488,
    slug: "vps-28-vps-2-4-30",
    name: "VPS 2-4-30",
    badge: "Phổ biến nhất",
    popular: true,
    site: "CLOUDNEST",
    cpu: 2,
    ram: 4,
    disk: 30,
    diskType: "SSD NVMe U.2 – vSAN",
    bandwidth: "200Mb/10Mb",
    networkPort: "1 Gbps",
    ipv4: 1,
    backup: "Tự động định kỳ",
    uptime: "99.9% SLA",
    support: "24/7/365 Kỹ thuật",
    description: "Cấu hình cân bằng hoàn hảo cho website bán hàng, web doanh nghiệp, cPanel hoặc Docker container.",
    monthlyPrice: 150000,
    pricing: {
      monthly: { billing_cycle: "monthly", label: "1 Tháng", months: 1, amount: 150000 },
      twomonthly: { billing_cycle: "twomonthly", label: "2 Tháng", months: 2, amount: 300000 },
      quarterly: { billing_cycle: "quarterly", label: "3 Tháng", months: 3, amount: 450000 },
      semiannually: { billing_cycle: "semiannually", label: "6 Tháng", months: 6, amount: 900000 },
      annually: { billing_cycle: "annually", label: "1 Năm", months: 12, amount: 1800000 },
      biennially: { billing_cycle: "biennially", label: "2 Năm", months: 24, amount: 3600000 },
      triennially: { billing_cycle: "triennially", label: "3 Năm", months: 36, amount: 5400000 },
    },
  },
  {
    id: 29,
    legacyId: "cloudnest-489",
    legacyMongoIds: ["6acfb50d8b93709de5e1961a", "29"],
    mongoId: "6ae076a852af28c6e0a7dd84",
    providerProductId: 489,
    slug: "vps-29-vps-3-6-60",
    name: "VPS 3-6-60",
    badge: "Hiệu năng cao",
    site: "CLOUDNEST",
    cpu: 3,
    ram: 6,
    disk: 60,
    diskType: "SSD NVMe U.2 – vSAN",
    bandwidth: "200Mb/10Mb",
    networkPort: "1 Gbps",
    ipv4: 1,
    backup: "Tự động định kỳ",
    uptime: "99.9% SLA",
    support: "24/7/365 Kỹ thuật",
    description: "Dung lượng 60GB SSD thoải mái lưu trữ dữ liệu, 6GB RAM phục vụ lưu lượng truy cập cao.",
    monthlyPrice: 240000,
    pricing: {
      monthly: { billing_cycle: "monthly", label: "1 Tháng", months: 1, amount: 240000 },
      twomonthly: { billing_cycle: "twomonthly", label: "2 Tháng", months: 2, amount: 480000 },
      quarterly: { billing_cycle: "quarterly", label: "3 Tháng", months: 3, amount: 720000 },
      semiannually: { billing_cycle: "semiannually", label: "6 Tháng", months: 6, amount: 1440000 },
      annually: { billing_cycle: "annually", label: "1 Năm", months: 12, amount: 2880000 },
      biennially: { billing_cycle: "biennially", label: "2 Năm", months: 24, amount: 5760000 },
      triennially: { billing_cycle: "triennially", label: "3 Năm", months: 36, amount: 8640000 },
    },
  },
  {
    id: 30,
    legacyId: "cloudnest-495",
    legacyMongoIds: ["6acfb50d8b93709de5e1961b", "30"],
    mongoId: "6ae076a852af28c6e0a7dd89",
    providerProductId: 495,
    slug: "vps-30-vps-4-8-60",
    name: "VPS 4-8-60",
    badge: "Khuyên dùng",
    site: "CLOUDNEST",
    cpu: 4,
    ram: 8,
    disk: 60,
    diskType: "SSD NVMe U.2 – vSAN",
    bandwidth: "200Mb/10Mb",
    networkPort: "1 Gbps",
    ipv4: 1,
    backup: "Tự động định kỳ",
    uptime: "99.9% SLA",
    support: "24/7/365 Kỹ thuật",
    description: "4 Core 8GB RAM mạnh mẽ, chuyên dụng cho hệ thống thương mại điện tử, CRM và multi-site.",
    monthlyPrice: 330000,
    pricing: {
      monthly: { billing_cycle: "monthly", label: "1 Tháng", months: 1, amount: 330000 },
      twomonthly: { billing_cycle: "twomonthly", label: "2 Tháng", months: 2, amount: 660000 },
      quarterly: { billing_cycle: "quarterly", label: "3 Tháng", months: 3, amount: 990000 },
      semiannually: { billing_cycle: "semiannually", label: "6 Tháng", months: 6, amount: 1980000 },
      annually: { billing_cycle: "annually", label: "1 Năm", months: 12, amount: 3960000 },
      biennially: { billing_cycle: "biennially", label: "2 Năm", months: 24, amount: 7920000 },
      triennially: { billing_cycle: "triennially", label: "3 Năm", months: 36, amount: 11880000 },
    },
  },
  {
    id: 31,
    legacyId: "cloudnest-496",
    legacyMongoIds: ["6acfb50d8b93709de5e1961c", "31"],
    mongoId: "6ae076a952af28c6e0a7dd8f",
    providerProductId: 496,
    slug: "vps-31-vps-6-12-80",
    name: "VPS 6-12-80",
    badge: "Doanh nghiệp",
    site: "CLOUDNEST",
    cpu: 6,
    ram: 12,
    disk: 80,
    diskType: "SSD NVMe U.2 – vSAN",
    bandwidth: "200Mb/10Mb",
    networkPort: "1 Gbps",
    ipv4: 1,
    backup: "Tự động định kỳ",
    uptime: "99.9% SLA",
    support: "24/7/365 Kỹ thuật",
    description: "Cấu hình chuẩn Enterprise, đảm bảo tính sẵn sàng cao và khả năng xử lý dữ liệu lớn.",
    monthlyPrice: 510000,
    pricing: {
      monthly: { billing_cycle: "monthly", label: "1 Tháng", months: 1, amount: 510000 },
      twomonthly: { billing_cycle: "twomonthly", label: "2 Tháng", months: 2, amount: 1020000 },
      quarterly: { billing_cycle: "quarterly", label: "3 Tháng", months: 3, amount: 1530000 },
      semiannually: { billing_cycle: "semiannually", label: "6 Tháng", months: 6, amount: 3060000 },
      annually: { billing_cycle: "annually", label: "1 Năm", months: 12, amount: 6120000 },
      biennially: { billing_cycle: "biennially", label: "2 Năm", months: 24, amount: 12240000 },
      triennially: { billing_cycle: "triennially", label: "3 Năm", months: 36, amount: 18360000 },
    },
  },
  {
    id: 32,
    legacyId: "cloudnest-490",
    legacyMongoIds: ["6acfb50d8b93709de5e1961d", "32"],
    mongoId: "6ae076a952af28c6e0a7dd97",
    providerProductId: 490,
    slug: "vps-32-vps-8-16-90",
    name: "VPS 8-16-90",
    badge: "Tối thượng",
    site: "CLOUDNEST",
    cpu: 8,
    ram: 16,
    disk: 90,
    diskType: "SSD NVMe U.2 – vSAN",
    bandwidth: "200Mb/10Mb",
    networkPort: "1 Gbps",
    ipv4: 1,
    backup: "Tự động định kỳ",
    uptime: "99.9% SLA",
    support: "24/7/365 Kỹ thuật",
    description: "Sức mạnh tối đa 8 vCPU, 16GB RAM cho workload nặng, game server, streaming và hệ thống lớn.",
    monthlyPrice: 636000,
    pricing: {
      monthly: { billing_cycle: "monthly", label: "1 Tháng", months: 1, amount: 636000 },
      twomonthly: { billing_cycle: "twomonthly", label: "2 Tháng", months: 2, amount: 1272000 },
      quarterly: { billing_cycle: "quarterly", label: "3 Tháng", months: 3, amount: 1908000 },
      semiannually: { billing_cycle: "semiannually", label: "6 Tháng", months: 6, amount: 3816000 },
      annually: { billing_cycle: "annually", label: "1 Năm", months: 12, amount: 7632000 },
      biennially: { billing_cycle: "biennially", label: "2 Năm", months: 24, amount: 15264000 },
      triennially: { billing_cycle: "triennially", label: "3 Năm", months: 36, amount: 22896000 },
    },
  },
]

export const VPS_ADDONS: VpsAddonConfig[] = [
  {
    key: "cpu",
    label: "CPU thêm",
    unit: "Core",
    step: 1,
    max: 16,
    monthlyPricePerUnit: 40000,
  },
  {
    key: "ram",
    label: "RAM thêm",
    unit: "GB",
    step: 1,
    max: 32,
    monthlyPricePerUnit: 35000,
  },
  {
    key: "disk",
    label: "SSD thêm",
    unit: "10 GB",
    step: 10,
    max: 200,
    monthlyPricePerUnit: 25000,
  },
]

export const VPS_OS_LIST: VpsOsOption[] = [
  { id: "9", name: "AlmaLinux 8", image: "/assets/images/almalinux.png", family: "almalinux" },
  { id: "16", name: "AlmaLinux 9", image: "/assets/images/almalinux.png", family: "almalinux" },
  { id: "10", name: "Debian 12", image: "/assets/images/debian.png", family: "debian" },
  { id: "14", name: "FPT-Windows2012-NRO-vsc", image: "/assets/images/windows.png", family: "windows" },
  { id: "3", name: "Linux CentOS 7 64bit", image: "/assets/images/centos.png", family: "centos" },
  { id: "6", name: "Linux Ubuntu-20.04", image: "/assets/images/ubuntu.png", family: "ubuntu" },
  { id: "7", name: "Linux Ubuntu-22.04", image: "/assets/images/ubuntu.png", family: "ubuntu" },
  { id: "11", name: "Linux Ubuntu-24.04", image: "/assets/images/ubuntu.png", family: "ubuntu" },
  { id: "5", name: "Windows 10 64bit", image: "/assets/images/windows.png", family: "windows" },
  { id: "17", name: "Windows 2012 60GB", image: "/assets/images/windows.png", family: "windows" },
  { id: "15", name: "Windows 2012 LCA", image: "/assets/images/windows.png", family: "windows" },
  { id: "13", name: "Windows 2012 NRO", image: "/assets/images/windows.png", family: "windows" },
  { id: "8", name: "Windows 2012 R2 Tool NRO", image: "/assets/images/windows.png", family: "windows" },
  { id: "1", name: "Windows Server 2012 R2", image: "/assets/images/windows.png", family: "windows" },
  { id: "2", name: "Windows Server 2016", image: "/assets/images/windows.png", family: "windows" },
  { id: "4", name: "Windows Server 2019", image: "/assets/images/windows.png", family: "windows" },
  { id: "12", name: "Windows Server 2022", image: "/assets/images/windows.png", family: "windows" },
  { id: "18", name: "Windows Server 2025", image: "/assets/images/windows.png", family: "windows" },
]

export function resolveVpsOs(osInput: string | number | null | undefined): { osId: string; osName: string } {
  if (osInput === undefined || osInput === null) {
    return { osId: "7", osName: "Linux Ubuntu-22.04" }
  }
  const trimmed = String(osInput).trim()
  if (!trimmed) {
    return { osId: "7", osName: "Linux Ubuntu-22.04" }
  }
  // Try matching by id
  const byId = VPS_OS_LIST.find((o) => o.id === trimmed)
  if (byId) return { osId: byId.id, osName: byId.name }

  // Try matching by exact name
  const lower = trimmed.toLowerCase()
  const byName = VPS_OS_LIST.find((o) => o.name.toLowerCase() === lower)
  if (byName) return { osId: byName.id, osName: byName.name }

  // Try matching by partial name
  const byPartial = VPS_OS_LIST.find((o) => o.name.toLowerCase().includes(lower) || lower.includes(o.name.toLowerCase()))
  if (byPartial) return { osId: byPartial.id, osName: byPartial.name }

  // If numeric string, return as id
  if (/^\d+$/.test(trimmed)) return { osId: trimmed, osName: `OS #${trimmed}` }

  // Fallback default
  return { osId: "7", osName: trimmed }
}

export function getVpsPlanById(id: string | number): VpsPlanDetail | null {
  if (id === undefined || id === null) return null
  const str = String(id).trim()
  if (!str) return null
  const lower = str.toLowerCase()
  const numericId = Number(str)

  return (
    CLOUDNEST_VPS_PLANS.find(
      (p) =>
        (p.mongoId && p.mongoId === str) ||
        (p.legacyMongoIds && p.legacyMongoIds.includes(str)) ||
        p.legacyId === str ||
        p.legacyId === `cloudnest-${str}` ||
        `cloudnest-${p.id}` === str ||
        String(p.providerProductId) === str ||
        (!Number.isNaN(numericId) && (p.id === numericId || p.providerProductId === numericId)) ||
        (p.slug && p.slug.toLowerCase() === lower) ||
        p.name.toLowerCase() === lower ||
        (p.slug && (p.slug.includes(lower) || lower.includes(p.slug)))
    ) ?? null
  )
}

export function formatVnd(value: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value)
}

export function calculateVpsOrderPrice(
  plan: VpsPlanDetail,
  cycleKey: string,
  addonCpuCount: number = 0,
  addonRamCount: number = 0,
  addonDiskCount: number = 0, // in units of 10GB or GB
  rates?: { cpu?: number; ram?: number; disk?: number }
) {
  const cycle = plan.pricing[cycleKey] ?? plan.pricing.monthly
  const months = cycle.months || 1
  const basePrice = cycle.amount

  const cpuUnitRate = rates?.cpu ?? 40000
  const ramUnitRate = rates?.ram ?? 35000
  const diskUnitRate = rates?.disk ?? 25000

  // Addons are charged per month * cycle months
  const cpuAddonPrice = Math.max(0, addonCpuCount) * cpuUnitRate * months
  const ramAddonPrice = Math.max(0, addonRamCount) * ramUnitRate * months
  // Support both 10GB chunks (1, 2, 3...) and GB values (10, 20, 30...)
  const diskUnits =
    addonDiskCount >= 10
      ? Math.max(0, Math.floor(addonDiskCount / 10))
      : Math.max(0, Math.floor(addonDiskCount))
  const diskAddonPrice = diskUnits * diskUnitRate * months

  const addonsTotal = cpuAddonPrice + ramAddonPrice + diskAddonPrice
  const total = basePrice + addonsTotal

  return {
    cycle,
    months,
    basePrice,
    cpuAddonPrice,
    ramAddonPrice,
    diskAddonPrice,
    addonsTotal,
    total,
  }
}

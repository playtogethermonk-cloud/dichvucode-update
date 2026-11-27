import { connectDB } from "@/lib/db"
import { getSiteOption, setSiteOptions } from "@/models/setting.model"
import { cached, invalidate } from "@/lib/cache"

export interface ServiceMaintenanceItem {
  id: string
  name: string
  href: string
  historyHref: string
  isMaintenance: boolean
  message: string
}

export const DEFAULT_SERVICES_MAINTENANCE: ServiceMaintenanceItem[] = [
  {
    id: "source_code",
    name: "Mã Nguồn",
    href: "/source-code",
    historyHref: "/customer/history/code",
    isMaintenance: false,
    message: "Dịch vụ Mã Nguồn đang tạm thời bảo trì để nâng cấp.",
  },
  {
    id: "domain",
    name: "Tên Miền",
    href: "/domain",
    historyHref: "/customer/history/domain",
    isMaintenance: false,
    message: "Dịch vụ Tên Miền đang tạm thời bảo trì để nâng cấp.",
  },
  {
    id: "cronjob",
    name: "Cronjob",
    href: "/cronjob",
    historyHref: "/customer/history/cronjob",
    isMaintenance: false,
    message: "Dịch vụ Cronjob đang tạm thời bảo trì để nâng cấp.",
  },
  {
    id: "create_logo",
    name: "Tạo Logo",
    href: "/create-logo",
    historyHref: "/customer/history/logo",
    isMaintenance: false,
    message: "Dịch vụ Tạo Logo đang tạm thời bảo trì để nâng cấp.",
  },
  {
    id: "create_website",
    name: "Tạo Website",
    href: "/create-website",
    historyHref: "/customer/history/website",
    isMaintenance: false,
    message: "Dịch vụ Tạo Website đang tạm thời bảo trì để nâng cấp.",
  },
  {
    id: "hosting",
    name: "Hosting nvme",
    href: "/hosting",
    historyHref: "/customer/history/hosting",
    isMaintenance: false,
    message: "Dịch vụ Hosting đang tạm thời bảo trì để nâng cấp.",
  },
  {
    id: "vps",
    name: "Cloud vps việt",
    href: "/vps",
    historyHref: "/customer/history/vps",
    isMaintenance: false,
    message: "Dịch vụ Cloud VPS đang tạm thời bảo trì để nâng cấp.",
  },
  {
    id: "proxy",
    name: "Proxy IPv4",
    href: "/proxy",
    historyHref: "/customer/history/proxy",
    isMaintenance: false,
    message: "Dịch vụ Proxy IPv4 đang tạm thời bảo trì để nâng cấp.",
  },
]

const CACHE_KEY = "services_maintenance"
const CACHE_TTL_SECONDS = 60

export async function getServicesMaintenance(): Promise<ServiceMaintenanceItem[]> {
  return cached(
    CACHE_KEY,
    CACHE_TTL_SECONDS,
    async () => {
      await connectDB()
      const raw = (await getSiteOption("services_maintenance")) || "[]"
      let storedList: Partial<ServiceMaintenanceItem>[] = []
      try {
        storedList = JSON.parse(raw)
      } catch {
        storedList = []
      }

      if (!Array.isArray(storedList)) {
        storedList = []
      }

      const map = new Map<string, Partial<ServiceMaintenanceItem>>()
      for (const item of storedList) {
        if (item && item.id) {
          map.set(item.id, item)
        }
      }

      return DEFAULT_SERVICES_MAINTENANCE.map((def) => {
        const found = map.get(def.id)
        return {
          id: def.id,
          name: def.name,
          href: def.href,
          historyHref: def.historyHref,
          isMaintenance: typeof found?.isMaintenance === "boolean" ? found.isMaintenance : def.isMaintenance,
          message: (found?.message && typeof found.message === "string") ? found.message : def.message,
        }
      })
    }
  )
}

export async function saveServicesMaintenance(items: ServiceMaintenanceItem[]): Promise<{ success: boolean }> {
  await connectDB()
  const payload = DEFAULT_SERVICES_MAINTENANCE.map((def) => {
    const found = items.find((it) => it.id === def.id)
    return {
      id: def.id,
      name: def.name,
      href: def.href,
      historyHref: def.historyHref,
      isMaintenance: Boolean(found?.isMaintenance),
      message: found?.message?.trim() || def.message,
    }
  })

  await setSiteOptions({
    services_maintenance: JSON.stringify(payload),
  })

  await invalidate(CACHE_KEY)
  return { success: true }
}

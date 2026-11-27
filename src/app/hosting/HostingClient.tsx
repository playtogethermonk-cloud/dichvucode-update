"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { CustomerShell } from "@/components/customer/customer-shell"
import { useTRPC } from "@/trpc/client"
import {
  Home,
  Database,
  HardDrive,
  Globe,
  Lock,
  Headphones,
  Terminal,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react"

type Package = {
  id: string
  legacyId: string
  name: string
  description?: string | null
  price: number
  billingCycle: string
  diskMb?: number | null
  bandwidthGb?: number | null
  features?: Record<string, unknown> | null
}

function formatDisk(value: unknown): string {
  const megabytes = Number(value)
  if (!Number.isFinite(megabytes) || megabytes <= 0 || megabytes >= 999_999_999_999_990) {
    return "Không giới hạn"
  }
  return `${megabytes.toLocaleString("vi-VN")} MB`
}

function formatBandwidth(value: unknown): string {
  const megabytes = Number(value)
  if (!Number.isFinite(megabytes) || megabytes <= 0 || megabytes >= 999_999_999_999_990) {
    return "Không giới hạn"
  }
  return `${megabytes.toLocaleString("vi-VN")} MB`
}

function formatAddonDomains(value: unknown): string {
  const normalized = String(value ?? "").trim()
  return !normalized || normalized.toLowerCase() === "unlimited"
    ? "Không giới hạn"
    : normalized
}

function SpecItem({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: string
}) {
  return (
    <div className="flex items-center text-sm text-foreground/90">
      <div className="w-6 mr-3 text-muted-foreground flex items-center justify-center shrink-0">
        <Icon className="h-4 w-4" />
      </div>
      <span>
        <strong className="font-semibold text-foreground">{label}:</strong> {value}
      </span>
    </div>
  )
}

function FeatureItem({
  icon: Icon,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>
  value: string
}) {
  return (
    <div className="flex items-center text-sm text-foreground/90">
      <div className="w-6 mr-3 text-muted-foreground flex items-center justify-center shrink-0">
        <Icon className="h-4 w-4" />
      </div>
      <span>{value}</span>
    </div>
  )
}

function HostingCardSkeleton() {
  return (
    <div className="flex flex-col h-full rounded-2xl border border-border/70 bg-card p-6 animate-pulse">
      <div className="h-5 w-24 bg-muted rounded mx-auto mb-3" />
      <div className="h-7 w-36 bg-muted rounded mx-auto mb-6" />
      <div className="space-y-3 flex-grow my-4">
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="h-4 w-4 bg-muted rounded shrink-0" />
            <div className="h-4 bg-muted rounded w-full" />
          </div>
        ))}
      </div>
      <div className="h-10 w-full bg-muted rounded-xl mt-4" />
    </div>
  )
}

export function HostingClient() {
  const trpc = useTRPC()
  const packages = useQuery(trpc.hosting.packages.queryOptions({ type: "hosting" }))

  return (
    <CustomerShell>
      <div className="space-y-6">
        {/* Breadcrumb & Page Head */}
        <div className="space-y-2">
          <nav aria-label="breadcrumb">
            <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <li>
                <Link
                  href="/dashboard"
                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>Trang chủ</span>
                </Link>
              </li>
              <li className="text-muted-foreground/60">/</li>
              <li className="font-medium text-foreground">Hosting</li>
            </ol>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Sắm Hosting Mới
          </h1>
          <p className="text-sm text-muted-foreground">
            Lựa chọn gói hosting phù hợp với tốc độ cao và ổn định
          </p>
        </div>

        {/* Category Center Badge */}
        <div className="text-center pt-2 pb-1">
          <span className="inline-flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/5 px-6 py-2 text-sm font-bold tracking-wider text-primary shadow-sm uppercase">
            <Database className="h-4 w-4" />
            HOSTING
          </span>
        </div>

        {/* Packages Grid */}
        {packages.isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <HostingCardSkeleton key={n} />
            ))}
          </div>
        ) : packages.data?.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {packages.data.map((pkg: Package) => {
              const diskValue = pkg.diskMb ?? (pkg.features?.diskQuota as any)
              const bandwidthValue = pkg.bandwidthGb ?? (pkg.features?.bandwidthLimit as any)
              const addonDomainsValue = pkg.features?.maxAddonDomains

              return (
                <div key={pkg.id}>
                  <article className="hosting-card group flex flex-col h-full rounded-2xl border border-border/80 bg-card hover:border-primary transition-all duration-200 overflow-hidden hover:shadow-lg dark:hover:shadow-primary/5">
                    {/* Header: Package Name & Price */}
                    <div className="p-6 pb-2 text-center">
                      <h2 className="text-lg font-bold text-foreground mb-1.5">
                        {pkg.name}
                      </h2>
                      <div className="text-xl font-bold text-foreground">
                        {pkg.price.toLocaleString("vi-VN")} VNĐ/ Tháng
                      </div>
                      {pkg.description && (
                        <div className="text-xs text-muted-foreground mt-1 line-clamp-2">
                          {pkg.description}
                        </div>
                      )}
                    </div>

                    {/* Specifications List */}
                    <div className="hosting-specs px-6 py-4 flex-grow space-y-3">
                      <SpecItem
                        icon={Database}
                        label="Dung lượng"
                        value={formatDisk(diskValue)}
                      />
                      <SpecItem
                        icon={HardDrive}
                        label="Băng thông"
                        value={formatBandwidth(bandwidthValue)}
                      />
                      <SpecItem
                        icon={Globe}
                        label="Miền khác & Alias"
                        value={formatAddonDomains(addonDomainsValue)}
                      />
                      <SpecItem
                        icon={Lock}
                        label="SSL"
                        value="Miễn phí"
                      />
                      <SpecItem
                        icon={Headphones}
                        label="Hỗ trợ"
                        value="Ticket trực tuyến"
                      />
                      <FeatureItem
                        icon={Terminal}
                        value="Không hỗ trợ terminal"
                      />
                      <FeatureItem
                        icon={ShieldCheck}
                        value="Hỗ trợ antiddos nhẹ"
                      />
                    </div>

                    {/* Action Button */}
                    <div className="p-6 pt-2">
                      <Link
                        href={`/hosting/${encodeURIComponent(pkg.id || pkg.legacyId)}`}
                        className="btn-buy-hosting w-full flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition shadow-sm active:scale-[0.99]"
                      >
                        <ShoppingCart className="h-4 w-4" />
                        <span>Đăng ký ngay</span>
                      </Link>
                    </div>
                  </article>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border/80 p-12 text-center bg-card/50">
            <Database className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-60" />
            <h3 className="text-base font-semibold text-foreground mb-1">
              Chưa có gói Hosting khả dụng
            </h3>
            <p className="text-sm text-muted-foreground">
              Vui lòng quay lại sau hoặc liên hệ bộ phận hỗ trợ khách hàng.
            </p>
          </div>
        )}
      </div>
    </CustomerShell>
  )
}

"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { CustomerShell } from "@/components/customer/customer-shell"
import {
  Home,
  Server,
  Cpu,
  Layers,
  HardDrive,
  Globe,
  ShoppingCart,
  ShieldCheck,
  Clock,
  Monitor,
  MapPin,
} from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"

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
        <Icon className="h-4 w-4 text-primary" />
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
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <span>{value}</span>
    </div>
  )
}

export function VpsClient() {
  const trpc = useTRPC()
  const vpsPackagesQuery = useQuery(trpc.hosting.packages.queryOptions({ type: "vps" }))

  // Chỉ hiển thị các gói đang có trong MongoDB; không fallback catalog/provider.
  const products = (vpsPackagesQuery.data || []).map((pkg) => {
    const metadata = (pkg.metadata || {}) as Record<string, unknown>
    const ramGb = pkg.ramMb ? Math.round(pkg.ramMb / 1024) : 0
    return {
      id: pkg.id,
      mongoId: pkg.id,
      name: pkg.name,
      monthlyPrice: Number(pkg.price),
      cpu: Number(pkg.cpuCores),
      ram: ramGb,
      disk: Number(pkg.storageGb),
      diskType: String(metadata.diskType || "SSD NVMe"),
      bandwidth: metadata.bandwidth && metadata.bandwidth !== "Theo cấu hình gói"
        ? String(metadata.bandwidth)
        : "200Mb/10Mb",
      ipv4: Number(metadata.ipv4 ?? 1),
    }
  }).filter((pkg) =>
    pkg.name && pkg.monthlyPrice > 0 && pkg.cpu > 0 && pkg.ram > 0 && pkg.disk > 0
  )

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
              <li className="font-medium text-foreground">Cloud VPS</li>
            </ol>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Sắm Cloud VPS Mới
          </h1>
          <p className="text-sm text-muted-foreground">
            Cloud VPS được cấu hình theo thông tin thực tế của từng gói, quản lý trực tuyến.
          </p>
        </div>

        {/* Packages Grid */}
        {vpsPackagesQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="rounded-2xl border border-border/80 bg-card p-6 space-y-4">
                <div className="space-y-2 text-center flex flex-col items-center">
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-7 w-1/2" />
                </div>
                <div className="pt-4 border-t border-border/50 space-y-3">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-4/6" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
                <Skeleton className="h-10 w-full rounded-xl mt-6" />
              </div>
            ))}
          </div>
        ) : products.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {products.map((product) => {
              const listedPrice = product.monthlyPrice

              return (
                <div key={product.id}>
                  <article className="group flex flex-col h-full rounded-2xl border border-border/80 bg-card hover:border-primary transition-all duration-200 overflow-hidden hover:shadow-lg dark:hover:shadow-primary/5">
                    {/* Header: Package Name & Price */}
                    <div className="p-6 pb-2 text-center">
                      <h2 className="text-lg font-bold text-foreground mb-1.5">
                        {product.name}
                      </h2>
                      <div className="text-xl font-bold text-foreground">
                        {listedPrice.toLocaleString("vi-VN")} VNĐ/ Tháng
                      </div>
                    </div>

                    {/* Specifications List */}
                    <div className="px-6 py-4 flex-grow space-y-3 border-t border-border/50">
                      <SpecItem
                        icon={Cpu}
                        label="CPU"
                        value={`${product.cpu} core Platinum 8171M 2.6GHz`}
                      />
                      <SpecItem
                        icon={Layers}
                        label="Memory"
                        value={`${product.ram} GB RAM DDR4 2666MHz`}
                      />
                      <SpecItem
                        icon={HardDrive}
                        label="Disk"
                        value={`${product.disk} GB ${product.diskType || "SSD"}`}
                      />
                      <SpecItem icon={Server} label="Ip" value={`${product.ipv4} IP v4`} />
                      <SpecItem icon={Monitor} label="Hệ điều hành" value="Windows/Linux" />
                      <SpecItem icon={Globe} label="Băng thông" value={product.bandwidth} />
                      <SpecItem icon={MapPin} label="Vị trí máy chủ" value="Việt Nam" />
                    </div>

                    {/* Action Button */}
                    <div className="p-6 pt-2">
                      <Link
                        href={`/cloudvps/${product.mongoId || product.id}`}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition shadow-sm active:scale-[0.99]"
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
            <Server className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-60" />
            <h3 className="text-base font-semibold text-foreground mb-1">
              Chưa có gói Cloud VPS khả dụng
            </h3>
            <p className="text-sm text-muted-foreground">
              Vui lòng quay lại sau hoặc liên hệ bộ phận hỗ trợ kỹ thuật để được tư vấn.
            </p>
          </div>
        )}
      </div>
    </CustomerShell>
  )
}

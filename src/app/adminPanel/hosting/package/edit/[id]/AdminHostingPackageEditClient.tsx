"use client"

import { useState, useEffect, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/toast"
import {
  Layers,
  Save,
  ArrowLeft,
  CalendarDays,
  Loader2,
  HardDrive,
  Server,
} from "lucide-react"

export function AdminHostingPackageEditClient({ id }: { id: string }) {
  const router = useRouter()
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  const [name, setName] = useState("")
  const [packageName, setPackageName] = useState("")
  const [diskQuota, setDiskQuota] = useState(1024)
  const [bandwidthLimit, setBandwidthLimit] = useState("999999999999990")
  const [maxSubdomains, setMaxSubdomains] = useState("unlimited")
  const [maxParkedDomains, setMaxParkedDomains] = useState("unlimited")
  const [maxAddonDomains, setMaxAddonDomains] = useState("unlimited")
  const [language, setLanguage] = useState("vi")
  const [cpanelModule, setCpanelModule] = useState("jupiter")
  const [whmServerId, setWhmServerId] = useState("")
  const [whmPackage, setWhmPackage] = useState("")
  const [description, setDescription] = useState("")
  const [status, setStatus] = useState<number>(1)

  // Fetch package details
  const pkgQuery = useQuery({
    ...trpc.adminServiceCatalog.getHostingPackage.queryOptions({ id }),
    refetchOnWindowFocus: false,
  })

  // Fetch server list
  const serversQuery = useQuery(
    trpc.adminProviderConfig.listHostingServers.queryOptions()
  )
  const servers = (serversQuery.data as any)?.items ?? []

  useEffect(() => {
    if (pkgQuery.data) {
      const p: any = pkgQuery.data
      setName(p.name || "")
      setPackageName(p.package_name || p.packageName || "")
      setDiskQuota(p.disk_quota || p.diskQuota || p.diskMb || 1024)
      setBandwidthLimit(p.bandwidth_limit || p.bandwidthLimit || "999999999999990")
      setMaxSubdomains(p.max_subdomains || p.maxSubdomains || "unlimited")
      setMaxParkedDomains(p.max_parked_domains || p.maxParkedDomains || "unlimited")
      setMaxAddonDomains(p.max_addon_domains || p.maxAddonDomains || "unlimited")
      setLanguage(p.language || "vi")
      setCpanelModule(p.cpanel_module || p.cpanelModule || "jupiter")
      setWhmServerId(p.whm_server_id || p.whmServerId || p.features?.whmServerId || "")
      setWhmPackage(p.whm_package || p.whmPackage || p.features?.whmPackage || "")
      setDescription(p.description || "")
      setStatus(p.status ?? (p.active ? 1 : 0))
    }
  }, [pkgQuery.data])

  const updateMutation = useMutation(
    trpc.adminServiceCatalog.updateHostingPackage.mutationOptions({
      onSuccess: () => {
        toast.success("Cập nhật gói Hosting thành công!")
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.listHostingPackages.queryKey(),
        })
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.getHostingPackage.queryKey({ id }),
        })
        router.push("/adminPanel/hosting/package")
      },
      onError: (err) => {
        toast.error(err.message || "Cập nhật gói thất bại")
      },
    })
  )

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast.error("Vui lòng nhập tên gói")
      return
    }

    const realId = pkgQuery.data?.id || id

    updateMutation.mutate({
      id: realId,
      data: {
        name: name.trim(),
        package_name: packageName.trim() || undefined,
        disk_quota: Number(diskQuota) || 1024,
        bandwidth_limit: bandwidthLimit || "999999999999990",
        max_subdomains: maxSubdomains || "unlimited",
        max_parked_domains: maxParkedDomains || "unlimited",
        max_addon_domains: maxAddonDomains || "unlimited",
        language: language || "vi",
        cpanel_module: cpanelModule || "jupiter",
        whm_server_id: whmServerId || undefined,
        whm_package: whmPackage.trim() || undefined,
        description: description.trim() || undefined,
        status,
        active: status === 1,
      },
    })
  }

  if (pkgQuery.isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Đang tải thông tin gói Hosting...</span>
        </div>
      </div>
    )
  }

  if (pkgQuery.isError || !pkgQuery.data) {
    return (
      <div className="space-y-4 p-4 text-center">
        <div className="text-destructive font-medium">
          Không tìm thấy thông tin gói Hosting #{id}
        </div>
        <Link href="/adminPanel/hosting/package">
          <Button variant="outline" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách
          </Button>
        </Link>
      </div>
    )
  }

  const pkg = pkgQuery.data
  const targetId = pkg.legacyId || pkg.id

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Link href="/adminPanel" className="hover:text-foreground">
              Admin
            </Link>
            <span>/</span>
            <Link href="/adminPanel/hosting/package" className="hover:text-foreground">
              Hosting
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium">Chỉnh sửa gói</span>
          </div>
          <h1 className="mt-1 flex items-center gap-2 text-xl sm:text-2xl font-bold tracking-tight">
            <Layers className="h-5 w-5 sm:h-6 sm:w-6 text-primary shrink-0" />
            <span className="truncate">Chỉnh sửa gói: {pkg.name}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link href={`/adminPanel/hosting/package/duration/${targetId}`}>
            <Button size="sm" variant="outline" className="gap-1.5 border-blue-500/30 text-blue-600 hover:bg-blue-50 dark:text-blue-400">
              <CalendarDays className="h-4 w-4" />
              Quản lý thời hạn
            </Button>
          </Link>
          <Link href="/adminPanel/hosting/package">
            <Button size="sm" variant="outline" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Quay lại
            </Button>
          </Link>
        </div>
      </div>

      {/* Edit Form */}
      <div className="rounded-lg border bg-card p-4 sm:p-6 text-card-foreground shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Tên gói <span className="text-destructive">*</span>
              </label>
              <Input
                className="mt-1.5"
                placeholder="Ví dụ: HOSTING CHEAP 1"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Mã gói cPanel (Package Name) <span className="text-destructive">*</span>
              </label>
              <Input
                className="mt-1.5"
                placeholder="Ví dụ: cheap1"
                required
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Dung lượng (MB) <span className="text-destructive">*</span>
              </label>
              <Input
                type="number"
                min={100}
                step={100}
                className="mt-1.5"
                placeholder="1024"
                required
                value={diskQuota}
                onChange={(e) => setDiskQuota(Number(e.target.value) || 0)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Giới hạn băng thông (MB)
              </label>
              <Input
                className="mt-1.5"
                placeholder="999999999999990"
                value={bandwidthLimit}
                onChange={(e) => setBandwidthLimit(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Miền phụ tối đa
              </label>
              <Input
                className="mt-1.5"
                placeholder="unlimited"
                value={maxSubdomains}
                onChange={(e) => setMaxSubdomains(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Tên miền trỏ hướng tối đa
              </label>
              <Input
                className="mt-1.5"
                placeholder="unlimited"
                value={maxParkedDomains}
                onChange={(e) => setMaxParkedDomains(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Tên miền bổ sung (Addon) tối đa
              </label>
              <Input
                className="mt-1.5"
                placeholder="unlimited"
                value={maxAddonDomains}
                onChange={(e) => setMaxAddonDomains(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Ngôn ngữ
              </label>
              <select
className="mt-1.5 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="vi">Tiếng Việt (vi)</option>
                <option value="en">English (en)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Giao diện Theme cPanel
              </label>
              <Input
                className="mt-1.5"
                placeholder="jupiter"
                value={cpanelModule}
                onChange={(e) => setCpanelModule(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Máy chủ WHM phụ trách
              </label>
              <select
className="mt-1.5 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={whmServerId}
                onChange={(e) => setWhmServerId(e.target.value)}
              >
                <option value="">Máy chủ mặc định (Server đang bật)</option>
                {servers.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.ip || s.host}) {s.isDefault ? "— Mặc định" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Tên package cấu hình trên WHM
              </label>
              <Input
                className="mt-1.5"
                placeholder="Mặc định theo mã gói cPanel"
                value={whmPackage}
                onChange={(e) => setWhmPackage(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Trạng thái hiển thị
              </label>
              <select
className="mt-1.5 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={status}
                onChange={(e) => setStatus(Number(e.target.value))}
              >
                <option value={1}>Hiển thị (ON)</option>
                <option value={0}>Tạm ngưng / Ẩn (OFF)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase">
              Mô tả chi tiết gói Hosting
            </label>
            <textarea
className="mt-1.5 flex min-h-[90px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="Thông tin thêm về gói, ghi chú cấu hình..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t">
            <Link href="/adminPanel/hosting/package">
              <Button type="button" variant="outline">
                Hủy bỏ
              </Button>
            </Link>
            <Button
              type="submit"
              disabled={updateMutation.isPending}
              className="gap-2"
            >
              <Save className="h-4 w-4" />
              {updateMutation.isPending ? "Đang lưu..." : "Lưu thay đổi"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

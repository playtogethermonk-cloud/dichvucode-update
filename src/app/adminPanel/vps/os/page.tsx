"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import Link from "next/link"
import {
  Search,
  RotateCcw,
  Plus,
  Trash2,
  Image as ImageIcon,
  Upload,
  Save,
  Loader2,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Server,
  AlertCircle,
  CheckCircle2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"

export type ManagedOs = {
  id: string
  name: string
  image: string
  provider: "VNCLOUD" | "H2CLOUD" | "CLOUDNEST"
}

const PROVIDERS = ["VNCLOUD", "H2CLOUD", "CLOUDNEST"] as const
type Provider = (typeof PROVIDERS)[number]

export default function AdminVpsOsPage() {
  const [items, setItems] = useState<ManagedOs[]>([])
  const [images, setImages] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  // Filters & search
  const [activeTab, setActiveTab] = useState<string>("ALL")
  const [search, setSearch] = useState("")
  const [pageSize, setPageSize] = useState<number>(20)
  const [currentPage, setCurrentPage] = useState<number>(1)

  // Actions state
  const [busyAction, setBusyAction] = useState<string>("")
  const [deletingKey, setDeletingKey] = useState<string>("")
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [isBulkDeleting, setIsBulkDeleting] = useState(false)

  // Modals state
  const [syncModalOpen, setSyncModalOpen] = useState(false)
  const [syncProvider, setSyncProvider] = useState<string>("ALL")
  const [syncResults, setSyncResults] = useState<
    Array<{ site: string; status: string; msg: string }>
  >([])

  const [addModalOpen, setAddModalOpen] = useState(false)
  const [addProvider, setAddProvider] = useState<Provider>("VNCLOUD")
  const [apiOsList, setApiOsList] = useState<
    Array<{ id: string; name: string }>
  >([])
  const [loadingApiOs, setLoadingApiOs] = useState(false)
  const [customOsId, setCustomOsId] = useState("")
  const [customOsName, setCustomOsName] = useState("")

  const [imageModalOpen, setImageModalOpen] = useState(false)
  const [editingOsName, setEditingOsName] = useState("")
  const [imageUrlInput, setImageUrlInput] = useState("")
  const [uploadingImage, setUploadingImage] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Load OS from backend
  async function loadData() {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/vps-os", { cache: "no-store" })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Không thể tải danh sách OS")
      }
      setItems(data.items || [])
      setImages(data.images || {})
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi kết nối")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Filtered & Paginated
  const filtered = useMemo(() => {
    let result = items
    if (activeTab !== "ALL") {
      result = result.filter(
        (i) => String(i.provider).toUpperCase() === activeTab
      )
    }
    const q = search.trim().toLowerCase()
    if (q) {
      result = result.filter((i) =>
        `${i.name} ${i.id} ${i.provider}`.toLowerCase().includes(q)
      )
    }
    return result
  }, [items, activeTab, search])

  const totalPages =
    pageSize === 0 ? 1 : Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const displayedItems =
    pageSize === 0
      ? filtered
      : filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  // Sync OS
  async function handleSync() {
    setBusyAction("sync")
    setSyncResults([])
    try {
      const isAll = syncProvider === "ALL"
      const res = await fetch("/api/admin/vps-os", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: isAll ? "sync-all" : "sync",
          provider: isAll ? undefined : syncProvider,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Đồng bộ thất bại")
      }
      if (data.results) {
        setSyncResults(data.results)
      }
      toast.success(data.msg || "Đã đồng bộ OS thành công")
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Đồng bộ thất bại")
    } finally {
      setBusyAction("")
    }
  }

  // Load API OS for Add modal
  async function loadApiOs(provider: Provider) {
    setLoadingApiOs(true)
    setApiOsList([])
    try {
      const res = await fetch("/api/admin/vps-os", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "get-api",
          provider,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Không thể lấy OS từ API")
      }
      const rawItems = (data.items || []).map((x: any) => ({
        id: String(x.id),
        name: String(x.name),
      }))
      setApiOsList(rawItems)
      toast.success(`Đã tải ${rawItems.length} OS từ API`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lấy OS từ API")
    } finally {
      setLoadingApiOs(false)
    }
  }

  // Add Single OS
  async function handleAddOs(id: string, name: string) {
    if (!id.trim() || !name.trim()) {
      return toast.error("Vui lòng nhập ID và tên hệ điều hành")
    }
    setBusyAction("add")
    try {
      const res = await fetch("/api/admin/vps-os", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add",
          provider: addProvider,
          id: id.trim(),
          name: name.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Thêm OS thất bại")
      }
      toast.success(data.msg || "Đã thêm OS thành công")
      setCustomOsId("")
      setCustomOsName("")
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Thêm OS thất bại")
    } finally {
      setBusyAction("")
    }
  }

  // Delete OS
  async function handleDeleteOs(item: ManagedOs) {
    if (
      !confirm(
        `Bạn có chắc chắn muốn xóa OS "${item.name}" (${item.provider}) khỏi hệ thống?`
      )
    ) {
      return
    }
    const key = `${item.provider}:${item.id}`
    setDeletingKey(key)
    try {
      const res = await fetch("/api/admin/vps-os", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          provider: item.provider,
          id: item.id,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Xóa OS thất bại")
      }
      toast.success(data.msg || "Đã xóa hệ điều hành")
      setItems((prev) =>
        prev.filter(
          (candidate) =>
            !(
              candidate.id === item.id &&
              candidate.provider.toUpperCase() === item.provider.toUpperCase()
            )
        )
      )
      setSelectedKeys((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xóa OS")
    } finally {
      setDeletingKey("")
    }
  }

  // Bulk Delete OS
  async function handleBulkDelete() {
    if (selectedKeys.size === 0) return
    if (
      !confirm(
        `Bạn có chắc chắn muốn xóa ${selectedKeys.size} hệ điều hành đã chọn khỏi hệ thống? Thao tác này không thể hoàn tác.`
      )
    ) {
      return
    }
    setIsBulkDeleting(true)
    try {
      const itemsToDelete = Array.from(selectedKeys).map((k) => {
        const [provider, ...rest] = k.split(":")
        return { provider, id: rest.join(":") }
      })
      const res = await fetch("/api/admin/vps-os", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete-batch",
          items: itemsToDelete,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Xóa hàng loạt thất bại")
      }
      toast.success(data.msg || `Đã xóa ${selectedKeys.size} hệ điều hành`)
      setItems((prev) =>
        prev.filter((it) => !selectedKeys.has(`${it.provider}:${it.id}`))
      )
      setSelectedKeys(new Set())
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể xóa hàng loạt")
    } finally {
      setIsBulkDeleting(false)
    }
  }

  // Save All Images
  async function handleSaveImages() {
    setBusyAction("save-images")
    try {
      const res = await fetch("/api/admin/vps-os", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-images",
          images,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Không thể lưu ảnh OS")
      }
      toast.success("Đã lưu ảnh hệ điều hành thành công!")
      setItems((prev) =>
        prev.map((item) => ({
          ...item,
          image: images[item.name] || item.image,
        }))
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi lưu ảnh")
    } finally {
      setBusyAction("")
    }
  }

  // Upload image file
  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingImage(true)
    try {
      const formData = new FormData()
      formData.append("image", file)
      formData.append("os_name", editingOsName)

      const res = await fetch("/api/admin/vps-os-image", {
        method: "POST",
        body: formData,
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Tải ảnh lên thất bại")
      }
      setImageUrlInput(data.url)
      setImages((prev) => ({
        ...prev,
        [editingOsName]: data.url,
      }))
      toast.success("Tải ảnh lên thành công! Bấm 'Lưu ảnh' để hoàn tất.")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải ảnh thất bại")
    } finally {
      setUploadingImage(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  function handleSaveSingleImage() {
    if (!editingOsName) return
    setImages((prev) => ({
      ...prev,
      [editingOsName]: imageUrlInput.trim(),
    }))
    setItems((prev) =>
      prev.map((item) =>
        item.name === editingOsName
          ? { ...item, image: imageUrlInput.trim() || item.image }
          : item
      )
    )
    setImageModalOpen(false)
    toast.success(
      `Đã cập nhật ảnh cho ${editingOsName}. Hãy bấm "Lưu ảnh" để lưu cố định.`
    )
  }

  const getProviderBadge = (provider: string) => {
    const p = String(provider).toUpperCase()
    if (p === "VNCLOUD")
      return (
        <Badge className="bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30">
          VNCLOUD
        </Badge>
      )
    if (p === "CLOUDNEST")
      return (
        <Badge className="bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30">
          CLOUDNEST
        </Badge>
      )
    if (p === "H2CLOUD")
      return (
        <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30">
          H2CLOUD
        </Badge>
      )
    return <Badge variant="outline">{provider}</Badge>
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <span>Cloud VPS</span>
            <span>/</span>
            <span className="text-foreground font-medium">OS VPS</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">OS VPS</h1>
          <p className="text-sm text-muted-foreground">
            Quản lý và đồng bộ danh sách hệ điều hành Cloud VPS từ các nhà cung cấp
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={() => {
              setApiOsList([])
              setAddModalOpen(true)
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Thêm OS
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSyncResults([])
              setSyncModalOpen(true)
            }}
            disabled={busyAction !== ""}
          >
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Đồng bộ OS
          </Button>
          <Button
            variant="default"
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
            onClick={handleSaveImages}
            disabled={busyAction !== ""}
          >
            {busyAction === "save-images" ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-1.5 h-4 w-4" />
            )}
            Lưu ảnh
          </Button>
          <Link href="/adminPanel/vps/config">
            <Button variant="ghost" size="sm">
              <Server className="mr-1.5 h-4 w-4" />
              Cấu hình API
            </Button>
          </Link>
        </div>
      </div>

      {/* Main Card */}
      <Card>
        <CardHeader className="pb-3 border-b">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base font-semibold">
                DANH SÁCH OS (TẤT CẢ NHÀ CUNG CẤP)
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Tổng cộng {items.length} hệ điều hành đã được kích hoạt trong hệ thống
              </CardDescription>
            </div>
            {/* Search Input */}
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Tìm theo tên, ID hoặc nhà cung cấp..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setCurrentPage(1)
                }}
                className="pl-9 h-9 text-sm"
              />
            </div>
          </div>

          {/* Provider Filter Tabs & Page Size */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { label: "TẤT CẢ", val: "ALL" },
                { label: "VNCLOUD", val: "VNCLOUD" },
                { label: "H2CLOUD", val: "H2CLOUD" },
                { label: "CLOUDNEST", val: "CLOUDNEST" },
              ].map((tab) => (
                <Button
                  key={tab.val}
                  size="sm"
                  variant={activeTab === tab.val ? "default" : "outline"}
                  className="h-8 text-xs font-medium"
                  onClick={() => {
                    setActiveTab(tab.val)
                    setCurrentPage(1)
                  }}
                >
                  {tab.label}
                  <span className="ml-1.5 rounded-full bg-muted/60 px-1.5 py-0.2 text-[10px]">
                    {tab.val === "ALL"
                      ? items.length
                      : items.filter(
                          (i) =>
                            String(i.provider).toUpperCase() === tab.val
                        ).length}
                  </span>
                </Button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Hiển thị:</span>
              <select
                className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value))
                  setCurrentPage(1)
                }}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={0}>Tất cả</option>
              </select>
              <span className="hidden sm:inline">
                ({displayedItems.length} / {filtered.length} kết quả)
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {/* Bulk Action Bar */}
          {selectedKeys.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-rose-500/10 border-b border-rose-500/20 text-sm animate-in fade-in slide-in-from-top-1">
              <div className="flex items-center gap-2">
                <Badge variant="destructive" className="font-semibold text-xs">
                  Đã chọn {selectedKeys.size} OS
                </Badge>
                <span className="text-xs text-muted-foreground hidden sm:inline">
                  Thao tác xóa hàng loạt các hệ điều hành đã chọn
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedKeys(new Set())}
                  disabled={isBulkDeleting}
                  className="h-8 text-xs text-muted-foreground hover:text-foreground"
                >
                  Bỏ chọn
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleBulkDelete}
                  disabled={isBulkDeleting}
                  className="h-8 text-xs font-semibold gap-1.5 shadow-xs"
                >
                  {isBulkDeleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Xóa {selectedKeys.size} OS đã chọn
                </Button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="w-[46px] text-center">
                    <Checkbox
                      checked={
                        displayedItems.length > 0 &&
                        displayedItems.every((it) =>
                          selectedKeys.has(`${it.provider}:${it.id}`)
                        )
                          ? true
                          : displayedItems.some((it) =>
                              selectedKeys.has(`${it.provider}:${it.id}`)
                            )
                          ? "indeterminate"
                          : false
                      }
                      onCheckedChange={() => {
                        const allOnPage =
                          displayedItems.length > 0 &&
                          displayedItems.every((it) =>
                            selectedKeys.has(`${it.provider}:${it.id}`)
                          )
                        setSelectedKeys((prev) => {
                          const next = new Set(prev)
                          if (allOnPage) {
                            displayedItems.forEach((it) =>
                              next.delete(`${it.provider}:${it.id}`)
                            )
                          } else {
                            displayedItems.forEach((it) =>
                              next.add(`${it.provider}:${it.id}`)
                            )
                          }
                          return next
                        })
                      }}
                      aria-label="Chọn tất cả OS trên trang"
                    />
                  </TableHead>
                  <TableHead className="w-[350px]">Hệ điều hành</TableHead>
                  <TableHead className="w-[120px] text-center">Ảnh hiện tại</TableHead>
                  <TableHead className="w-[160px]">Nhà cung cấp</TableHead>
                  <TableHead className="text-right w-[140px]">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-36 text-center">
                      <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <span className="text-sm">Đang tải danh sách OS...</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : displayedItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-36 text-center">
                      <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                        <AlertCircle className="h-8 w-8 text-amber-500/70" />
                        <span className="text-sm font-medium">
                          {search
                            ? "Không tìm thấy hệ điều hành phù hợp"
                            : "Chưa có hệ điều hành nào trong hệ thống."}
                        </span>
                        <span className="text-xs">
                          Hãy bấm “Đồng bộ OS” hoặc “Thêm OS” để lấy danh sách từ nhà cung cấp.
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  displayedItems.map((item) => {
                    const rowKey = `${item.provider}:${item.id}`
                    const isDeleting = deletingKey === rowKey
                    const isSelected = selectedKeys.has(rowKey)
                    const currentImg = images[item.name] || item.image || "/assets/images/windows.png"

                    return (
                      <TableRow
                        key={rowKey}
                        className={`hover:bg-muted/40 transition-colors ${
                          isSelected ? "bg-muted/30 dark:bg-muted/20" : ""
                        }`}
                      >
                        <TableCell className="text-center">
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => {
                              setSelectedKeys((prev) => {
                                const next = new Set(prev)
                                if (next.has(rowKey)) next.delete(rowKey)
                                else next.add(rowKey)
                                return next
                              })
                            }}
                            aria-label={`Chọn ${item.name}`}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="space-y-0.5">
                            <div className="font-semibold text-sm text-foreground">
                              {item.name}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs text-muted-foreground font-mono bg-muted/60 px-1.5 py-0.5 rounded">
                                ID: {item.id}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="inline-flex items-center justify-center p-1 rounded-md border bg-background shadow-xs">
                            <img
                              src={currentImg}
                              alt={item.name}
                              className="h-10 w-10 object-contain rounded"
                              onError={(e) => {
                                ;(e.target as HTMLImageElement).src =
                                  "/assets/images/windows.png"
                              }}
                            />
                          </div>
                        </TableCell>
                        <TableCell>{getProviderBadge(item.provider)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2.5 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                              title="Sửa ảnh hệ điều hành"
                              onClick={() => {
                                setEditingOsName(item.name)
                                setImageUrlInput(images[item.name] || item.image || "")
                                setImageModalOpen(true)
                              }}
                            >
                              <ImageIcon className="h-3.5 w-3.5 mr-1" />
                              Sửa ảnh
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/50"
                              title="Xóa hệ điều hành"
                              disabled={isDeleting}
                              onClick={() => handleDeleteOs(item)}
                            >
                              {isDeleting ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination Controls */}
          {pageSize > 0 && totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t">
              <span className="text-xs text-muted-foreground">
                Trang {safePage} / {totalPages} (Tổng {filtered.length} hệ điều hành)
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
                  let pageNum = idx + 1
                  if (totalPages > 5) {
                    if (safePage > 3) {
                      pageNum = safePage - 3 + idx
                    }
                    if (pageNum > totalPages) {
                      pageNum = totalPages - 4 + idx
                    }
                  }
                  return (
                    <Button
                      key={pageNum}
                      variant={safePage === pageNum ? "default" : "outline"}
                      size="sm"
                      className="h-8 w-8 p-0 text-xs"
                      onClick={() => setCurrentPage(pageNum)}
                    >
                      {pageNum}
                    </Button>
                  )
                })}
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* MODAL: Đồng bộ OS */}
      <Dialog open={syncModalOpen} onOpenChange={setSyncModalOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Đồng bộ hệ điều hành</DialogTitle>
            <DialogDescription>
              Tải danh sách OS mới nhất từ API đối tác Cloud VPS và lưu vào cơ sở dữ liệu.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Chọn nhà cung cấp</label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                value={syncProvider}
                disabled={busyAction === "sync"}
                onChange={(e) => setSyncProvider(e.target.value)}
              >
                <option value="ALL">Tất cả nhà cung cấp (VNCLOUD, H2CLOUD, CLOUDNEST)</option>
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Hệ thống sẽ kết nối trực tiếp đến API đối tác để cập nhật danh mục template/image.
              </p>
            </div>

            {/* Sync results display */}
            {syncResults.length > 0 && (
              <div className="space-y-2 rounded-lg border p-3 bg-muted/20">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Kết quả đồng bộ:
                </div>
                {syncResults.map((r) => (
                  <div
                    key={r.site}
                    className="flex items-center justify-between text-xs py-1 border-b last:border-0"
                  >
                    <span className="font-semibold">{r.site}:</span>
                    <span
                      className={`flex items-center gap-1 ${
                        r.status === "success"
                          ? "text-emerald-600 font-medium"
                          : "text-red-500 font-medium"
                      }`}
                    >
                      {r.status === "success" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5" />
                      )}
                      {r.msg}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              disabled={busyAction === "sync"}
              onClick={() => setSyncModalOpen(false)}
            >
              Đóng
            </Button>
            <Button
              disabled={busyAction === "sync"}
              onClick={handleSync}
            >
              {busyAction === "sync" ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  Đang đồng bộ...
                </>
              ) : (
                <>
                  <RotateCcw className="mr-1.5 h-4 w-4" />
                  Bắt đầu đồng bộ
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Thêm OS */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="sm:max-w-[650px] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Thêm hệ điều hành Cloud VPS</DialogTitle>
            <DialogDescription>
              Thêm OS từ API đối tác hoặc nhập thủ công mẫu hệ điều hành mới.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 overflow-y-auto flex-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Nhà cung cấp</label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  value={addProvider}
                  onChange={(e) => {
                    const p = e.target.value as Provider
                    setAddProvider(p)
                    setApiOsList([])
                  }}
                >
                  {PROVIDERS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <Button
                  variant="outline"
                  className="w-full h-[38px] text-xs"
                  disabled={loadingApiOs}
                  onClick={() => loadApiOs(addProvider)}
                >
                  {loadingApiOs ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Lấy danh sách OS từ API {addProvider}
                </Button>
              </div>
            </div>

            {/* List from API */}
            {apiOsList.length > 0 && (
              <div className="border rounded-md p-3 space-y-2 bg-muted/10 max-h-56 overflow-y-auto">
                <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground pb-1 border-b">
                  <span>Template từ API ({apiOsList.length} OS)</span>
                  <span>Thao tác</span>
                </div>
                {apiOsList.map((os) => {
                  const alreadyExists = items.some(
                    (it) =>
                      it.id === os.id &&
                      it.provider.toUpperCase() === addProvider.toUpperCase()
                  )
                  return (
                    <div
                      key={os.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b last:border-0 hover:bg-muted/30 px-1 rounded"
                    >
                      <div className="truncate pr-2">
                        <span className="font-semibold text-foreground">{os.name}</span>
                        <span className="text-muted-foreground font-mono ml-2">
                          ({os.id})
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant={alreadyExists ? "ghost" : "default"}
                        className="h-7 px-2.5 text-xs shrink-0"
                        disabled={alreadyExists || busyAction === "add"}
                        onClick={() => handleAddOs(os.id, os.name)}
                      >
                        {alreadyExists ? "Đã có" : "Thêm vào File"}
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Manual input */}
            <div className="border-t pt-3 space-y-3">
              <div className="text-xs font-semibold text-muted-foreground">
                Hoặc nhập thủ công OS:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs">OS ID (hoặc template ID)</label>
                  <Input
                    placeholder="VD: ubuntu-22.04"
                    value={customOsId}
                    onChange={(e) => setCustomOsId(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs">Tên hiển thị OS</label>
                  <Input
                    placeholder="VD: Ubuntu 22.04 LTS"
                    value={customOsName}
                    onChange={(e) => setCustomOsName(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>
              <Button
                size="sm"
                className="w-full text-xs"
                disabled={!customOsId.trim() || !customOsName.trim() || busyAction === "add"}
                onClick={() => handleAddOs(customOsId, customOsName)}
              >
                {busyAction === "add" ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                )}
                Thêm OS thủ công
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAddModalOpen(false)}>
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Sửa ảnh OS */}
      <Dialog open={imageModalOpen} onOpenChange={setImageModalOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Sửa ảnh hệ điều hành</DialogTitle>
            <DialogDescription>
              Cập nhật biểu tượng hiển thị cho <span className="font-semibold text-foreground">{editingOsName}</span>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            {/* Live Preview */}
            <div className="flex flex-col items-center justify-center p-4 border rounded-lg bg-muted/20">
              <span className="text-xs text-muted-foreground mb-2">Xem trước biểu tượng:</span>
              <div className="p-2 border rounded-md bg-background shadow-xs">
                <img
                  src={imageUrlInput || "/assets/images/windows.png"}
                  alt={editingOsName}
                  className="h-16 w-16 object-contain"
                  onError={(e) => {
                    ;(e.target as HTMLImageElement).src =
                      "/assets/images/windows.png"
                  }}
                />
              </div>
            </div>

            {/* URL Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Đường dẫn URL ảnh</label>
              <div className="flex gap-2">
                <Input
                  placeholder="/assets/images/ubuntu.png hoặc URL ảnh online"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Upload File */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Hoặc tải ảnh từ máy tính (PNG, JPG, WEBP - Max 5MB)</label>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="w-full text-xs h-9"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploadingImage ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Đang tải lên...
                    </>
                  ) : (
                    <>
                      <Upload className="mr-1.5 h-3.5 w-3.5" />
                      Chọn tệp ảnh tải lên
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setImageModalOpen(false)}>
              Hủy
            </Button>
            <Button onClick={handleSaveSingleImage}>
              Cập nhật ảnh
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

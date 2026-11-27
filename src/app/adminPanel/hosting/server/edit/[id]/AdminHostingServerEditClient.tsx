"use client"

import { useState, useEffect, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/toast"
import { Layers, Save, ArrowLeft, Loader2 } from "lucide-react"

export function AdminHostingServerEditClient({ id }: { id: string }) {
  const router = useRouter()
  const api = useTRPC()
  const queryClient = useQueryClient()

  const [ip, setIp] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [status, setStatus] = useState<number>(1)

  const serverQuery = useQuery({
    ...api.adminProviderConfig.getHostingServer.queryOptions({ id }),
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    if (serverQuery.data) {
      setIp(serverQuery.data.ip || "")
      setUsername(serverQuery.data.username || "")
      setStatus(serverQuery.data.status ?? 1)
    }
  }, [serverQuery.data])

  const updateMutation = useMutation(
    api.adminProviderConfig.updateHostingServer.mutationOptions({
      onSuccess: (data) => {
        toast.success(data.msg || "Đã cập nhật máy chủ")
        void queryClient.invalidateQueries({
          queryKey: api.adminProviderConfig.listHostingServers.queryKey(),
        })
        void queryClient.invalidateQueries({
          queryKey: api.adminProviderConfig.getHostingServer.queryKey({ id }),
        })
        router.push("/adminPanel/hosting/server")
      },
      onError: (err) => {
        toast.error(err.message || "Cập nhật thất bại")
      },
    })
  )

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!ip.trim() || !username.trim()) {
      toast.error("Vui lòng nhập IP máy chủ và tài khoản")
      return
    }
    updateMutation.mutate({
      id,
      ip: ip.trim(),
      username: username.trim(),
      password: password.trim() ? password.trim() : null,
      status,
    })
  }

  if (serverQuery.isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Đang tải thông tin máy chủ...</span>
        </div>
      </div>
    )
  }

  if (serverQuery.isError || !serverQuery.data) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-destructive font-semibold">
          Không tìm thấy máy chủ hoặc đã bị xóa.
        </p>
        <Link href="/adminPanel/hosting/server">
          <Button variant="outline" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách
          </Button>
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header matching vnhost.vn */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2.5 text-foreground">
          <Layers className="h-6 w-6 text-primary" />
          CHỈNH SỬA MÁY CHỦ
        </h1>
        <Link href="/adminPanel/hosting/server">
          <Button variant="outline" size="sm" className="gap-2 font-medium">
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách
          </Button>
        </Link>
      </div>

      {/* Card Edit matching vnhost.vn */}
      <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
        <div className="border-b px-6 py-4">
          <h2 className="text-base font-bold uppercase tracking-wider text-foreground">
            CHỈNH SỬA MÁY CHỦ
          </h2>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <label className="text-sm font-semibold">
                IP máy chủ:<span className="text-destructive ml-1">*</span>
              </label>
              <Input
                type="text"
                name="ip"
                placeholder="IP máy chủ"
                required
                value={ip}
                onChange={(e) => setIp(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold">
                Tài khoản:<span className="text-destructive ml-1">*</span>
              </label>
              <Input
                type="text"
                name="username"
                placeholder="Tài khoản"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold">Mật khẩu:</label>
              <Input
                type="password"
                name="password"
                placeholder="Để trống nếu không đổi"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Chỉ nhập khi bạn muốn thay đổi mật khẩu / API token kết nối máy chủ WHM.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold">Trạng thái:</label>
              <select
                className="w-full h-10 rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs focus:outline-none focus:ring-1 focus:ring-primary"
                value={status}
                onChange={(e) => setStatus(Number(e.target.value))}
              >
                <option value={1}>ON (Đang hoạt động)</option>
                <option value={0}>OFF (Tạm dừng)</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Lưu ý: Hệ thống chỉ cho phép một máy chủ WHM hoạt động tại một thời điểm.
              </p>
            </div>

            <div className="pt-3 flex items-center gap-3">
              <Button
                type="submit"
                disabled={updateMutation.isPending}
                className="gap-2 font-medium"
              >
                {updateMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Lưu ngay
              </Button>
              <Link href="/adminPanel/hosting/server">
                <Button type="button" variant="outline">
                  Hủy
                </Button>
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

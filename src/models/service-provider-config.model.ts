/**
 * ServiceProviderConfig — cấu hình kết nối nhà cung cấp hạ tầng.
 *
 * Tương ứng nguồn cấu hình bên vnhost.vn:
 *  - WHM  ← bảng `whm_info` (host, username, password)
 *  - VPS  ← bảng `options` theo site (api_username / api_app / api_secret / auth_token_vps)
 *
 * KHÔNG seed/không hard-code credential. Bản ghi do admin tạo trong DB;
 * mật khẩu/secret lưu dạng mã hoá bằng encryptValue().
 */
import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const PROVIDER_CONFIG_KINDS = ["whm", "vps_agency", "proxy_agency"] as const
export type ProviderConfigKind = (typeof PROVIDER_CONFIG_KINDS)[number]

export const VPS_AGENCY_SITES = ["VNCLOUD", "CLOUDNEST", "H2CLOUD"] as const
export type VpsAgencySite = (typeof VPS_AGENCY_SITES)[number]

export interface IServiceProviderConfig extends Document {
  kind: ProviderConfigKind
  /** WHM: stable server key. VPS: VNCLOUD | CLOUDNEST | H2CLOUD. Proxy: CLOUDNEST. */
  site: string
  label: string | null
  host: string | null
  username: string | null
  passwordEnc: string | null
  apiUsername: string | null
  apiApp: string | null
  apiSecretEnc: string | null
  /** CloudNest Proxy uses a dedicated API key; never reuse VPS agency credentials. */
  apiKeyEnc: string | null
  /** HTTP header carrying the dedicated CloudNest Proxy API key. */
  apiKeyHeader: string | null
  authTokenEnc: string | null
  enabled: boolean
  createdAt: Date
  updatedAt: Date
}

const serviceProviderConfigSchema = new Schema<IServiceProviderConfig>(
  {
    kind: { type: String, enum: PROVIDER_CONFIG_KINDS, required: true, index: true },
    site: { type: String, required: true, trim: true, uppercase: true },
    label: { type: String, default: null },
    host: { type: String, default: null },
    username: { type: String, default: null },
    passwordEnc: { type: String, default: null },
    apiUsername: { type: String, default: null },
    apiApp: { type: String, default: null },
    apiSecretEnc: { type: String, default: null },
    apiKeyEnc: { type: String, default: null },
    apiKeyHeader: { type: String, default: "api-key" },
    authTokenEnc: { type: String, default: null },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false, collection: "service_provider_configs" }
)

serviceProviderConfigSchema.index({ kind: 1, site: 1 }, { unique: true })

export const ServiceProviderConfig = registerModel<IServiceProviderConfig>(
  "ServiceProviderConfig",
  serviceProviderConfigSchema
)

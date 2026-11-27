import { timingSafeEqual } from "node:crypto"
import { isIP } from "node:net"
/** Dedicated admin REST credentials: separate READ and WRITE tokens, both
 * bound to a pre-existing VNHOST admin actor and verified edge IP. */
export function authorizedSmmAdminRest(headers: Headers, method: "GET" | "POST", env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== "production" || env.SMM_ADMIN_REST_ENABLED !== "true" ||
      env.SMM_MODE !== "live" || !/^[a-f\d]{24}$/i.test(env.SMM_ADMIN_REST_ACTOR_ID ?? "")) return false
  if (!["cf-connecting-ip", "x-real-ip"].includes(env.SMM_TRUSTED_CLIENT_IP_HEADER ?? "")) return false
  const ips = (env.SMM_ADMIN_REST_ALLOWED_IPS ?? "").split(",").map(v => v.trim()).filter(Boolean)
  if (!ips.length || ips.some(ip => isIP(ip) === 0)) return false
  const ip = headers.get(env.SMM_TRUSTED_CLIENT_IP_HEADER!)?.trim() ?? ""
  if (!ip || !ips.includes(ip)) return false
  if (!env.SMM_ADMIN_REST_READ_TOKEN || !env.SMM_ADMIN_REST_WRITE_TOKEN ||
      env.SMM_ADMIN_REST_READ_TOKEN === env.SMM_ADMIN_REST_WRITE_TOKEN) return false
  const token = method === "GET" ? env.SMM_ADMIN_REST_READ_TOKEN : env.SMM_ADMIN_REST_WRITE_TOKEN
  if (!token || !/^[A-Za-z0-9_.-]{40,256}$/.test(token)) return false
  const auth = headers.get("authorization") ?? ""
  if (!/^Bearer [A-Za-z0-9_.-]{40,256}$/.test(auth)) return false
  const supplied = Buffer.from(auth.slice(7))
  const correct = Buffer.from(token)
  return supplied.length === correct.length && timingSafeEqual(supplied, correct)
}

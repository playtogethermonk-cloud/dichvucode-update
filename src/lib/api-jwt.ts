/**
 * Sign / verify JWT 8h cho `/api/agency/get-token`.
 *
 * Pattern y theo xvps.vn:
 *  - HS256 với JWT_SECRET (đã có sẵn cho user-auth, dùng chung được)
 *  - TTL = 8h. Sau khi hết hạn → user gọi lại get-token.
 *  - Idempotent: nếu key có cachedToken còn hạn → trả lại token cũ
 *    (xem `getOrIssueToken` ở api-key.service)
 *
 * Payload chứa keyId + userId + scopes — đủ để authorize không cần DB lookup
 * trên hot path. Tuy nhiên handler vẫn phải verify key.status='active' (cache 60s).
 */
import jwt from "jsonwebtoken"
import { requireJwtSecret } from "./jwt-secret"
import type { Types } from "mongoose"

export const AGENCY_JWT_TTL_SEC = 8 * 60 * 60 // 8 giờ
export const AGENCY_JWT_AUDIENCE = "agency-api"

export interface AgencyJwtPayload {
  /** ApiCredential._id */
  kid: string
  /** User._id */
  uid: string
  /** Subset of scopes copied from ApiCredential */
  scopes: string[]
  /** Issue + expire epoch */
  iat?: number
  exp?: number
  aud?: string
}

export function signAgencyToken(input: {
  credentialId: Types.ObjectId | string
  userId: Types.ObjectId | string
  scopes: string[]
}): { token: string; expiresAt: Date; expiresIn: number } {
  const expiresIn = AGENCY_JWT_TTL_SEC
  const token = jwt.sign(
    {
      kid: String(input.credentialId),
      uid: String(input.userId),
      scopes: input.scopes,
    } satisfies Omit<AgencyJwtPayload, "iat" | "exp" | "aud">,
    requireJwtSecret(),
    {
      algorithm: "HS256",
      audience: AGENCY_JWT_AUDIENCE,
      expiresIn,
    }
  )
  return {
    token,
    expiresIn,
    expiresAt: new Date(Date.now() + expiresIn * 1000),
  }
}

export function verifyAgencyToken(token: string): AgencyJwtPayload | null {
  // Fail closed on misconfigured runtime, not during webpack page collection.
  const secret = requireJwtSecret()
  try {
    return jwt.verify(token, secret, {
      algorithms: ["HS256"],
      audience: AGENCY_JWT_AUDIENCE,
    }) as AgencyJwtPayload
  } catch {
    return null
  }
}

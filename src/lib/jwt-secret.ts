/**
 * Security boundary shared by all JWT consumers.
 *
 * Keep imports build-safe: Next.js evaluates route modules while collecting pages.
 * Require a strong secret for EVERY JWT signing / verification operation and
 * before starting the real custom server. Never manufacture a fallback secret.
 */
export function requireJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  const invalidExample = secret === "change-this-to-a-random-64-char-string"
  if (!secret || secret.trim().length < 32 || invalidExample) {
    throw new Error("JWT_SECRET must be configured with at least 32 non-whitespace characters (not the example value).")
  }
  return secret
}

/**
 * P37: explicit, narrowly-scoped authorization for destructive QA fixtures.
 * Unlike a generic "staging" flag, this accepts ONE local, credential-free,
 * disposable MongoDB replica-set URI and cannot target a remote/production DB.
 * Pure helper, evaluated BEFORE any network connection or database mutation.
 */
export const SMM_P37_EPHEMERAL_DB = "vnhost_smm_ci_staging"
export const SMM_P37_EPHEMERAL_ACK = "EPHEMERAL_P37_MONGO_WRITES_ARE_OK"

export type SmmP37CiConfig = Record<string, string | undefined>

export function smmP37EphemeralCiAllowed(env: SmmP37CiConfig, execute: boolean): boolean {
  if (!execute || env.CI !== "true" || env.GITHUB_ACTIONS !== "true" ||
      env.NODE_ENV !== "development" || env.SMM_MODE !== "mock" ||
      env.SMM_CHECKOUT_ENABLED !== "false" ||
      env.SMM_FINANCE_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      env.SMM_DISPATCH_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      env.SMM_UNKNOWN_REVIEW_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      env.SMM_P37_CI_ACK !== SMM_P37_EPHEMERAL_ACK ||
      env.SMM_FINANCE_STAGING_DB_NAME !== SMM_P37_EPHEMERAL_DB) return false
  try {
    // Exact equality rejects alternate hosts, embedded credentials, TLS options,
    // SRV records, URI fragments and any unexpected query parameter.
    const uri = new URL(env.MONGODB_URI ?? "")
    return uri.protocol === "mongodb:" && uri.hostname === "127.0.0.1" &&
      uri.port === "27017" && uri.username === "" && uri.password === "" &&
      uri.pathname === `/${SMM_P37_EPHEMERAL_DB}` && uri.hash === "" &&
      uri.searchParams.size === 2 && uri.searchParams.get("replicaSet") === "rs0" &&
      uri.searchParams.get("directConnection") === "true"
  } catch { return false }
}

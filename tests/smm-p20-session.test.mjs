import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { digestBrowserToken, sessionControlEnabled, safeDeviceLabel, sessionIsLive } from "../src/lib/smm/session-control.ts"
const src = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")
test("X05 disabled by default and hashed tokens do not expose bearer values", () => {
  assert.equal(sessionControlEnabled("false"), false)
  assert.equal(sessionControlEnabled(undefined), false)
  assert.equal(sessionControlEnabled("true"), true)
  assert.match(digestBrowserToken("eyJWT-sensitive-value"), /^[a-f\d]{64}$/)
  assert.notEqual(digestBrowserToken("a"), digestBrowserToken("b"))
  assert.throws(() => digestBrowserToken(""))
  assert.throws(() => digestBrowserToken("a".repeat(8193)))
})
test("X05 safe device names do not store raw user-agent", () => {
  assert.equal(safeDeviceLabel("Mozilla on Windows NT 10; secret=AAA"), "Windows")
  assert.equal(safeDeviceLabel("Agent with secret identifier"), "Thiết bị không xác định")
  assert.equal(sessionIsLive(null, new Date("2030-01-01"), new Date("2029-01-01")), true)
  assert.equal(sessionIsLive(new Date("2028-01-01"), new Date("2030-01-01"), new Date("2029-01-01")), false)
})
test("X05 issued sessions cover password, TOTP, passkey and OAuth; revoked sessions enforced", () => {
  for (const path of ["src/trpc/routers/auth.router.ts", "src/trpc/routers/passkey.router.ts", "src/app/api/auth/oauth/callback/[provider]/route.ts"]) {
    assert.match(src(path), /registerBrowserSession\(/, path)
  }
  for (const path of ["src/lib/session.ts", "src/trpc/init.ts", "src/app/authentication/layout.tsx", "src/app/api/admin/upload-source/route.ts"]) {
    assert.match(src(path), /verifyBrowserToken\(/, path)
  }
  const service = src("src/services/smm/session-control.service.ts")
  assert.match(service, /revokedAt: null, expiresAt: \{ \$gt: new Date\(\) \}/)
  assert.match(service, /\$ne: current/)
  assert.doesNotMatch(service, /password:|rawIp:/)
  assert.match(src(".env.example"), /SMM_SESSION_CONTROL_ENABLED=false/)
  assert.match(src("src/socket/io.ts"), /auth_browser_sessions/)
  assert.match(src("src/socket/io.ts"), /await verifySocketUser\(socket\)/)
})

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import path from "node:path"
import fs from "node:fs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const helperUrl = pathToFileURL(path.join(root, "src/lib/jwt-secret.ts")).href
const runner = `import { requireJwtSecret } from ${JSON.stringify(helperUrl)}; try { requireJwtSecret(); process.exit(0) } catch { process.exit(3) }`
function validate(value) {
  const env = { ...process.env }
  delete env.JWT_SECRET
  if (value !== undefined) env.JWT_SECRET = value
  return spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", runner], { env, encoding: "utf8" })
}

test("JWT is unusable without a configured secret", () => {
  assert.equal(validate(undefined).status, 3)
  assert.equal(validate("").status, 3)
  assert.equal(validate("short").status, 3)
  assert.equal(validate(" ".repeat(40)).status, 3)
})
test("example secret cannot be deployed", () => {
  assert.equal(validate("change-this-to-a-random-64-char-string").status, 3)
})
test("a strong runtime secret is accepted", () => {
  assert.equal(validate("a71cf8d9".repeat(8)).status, 0)
})
test("all JWT consumers enforce explicit algorithms and token purpose", () => {
  const auth = fs.readFileSync(path.join(root, "src/services/auth.service.ts"), "utf8")
  const passkey = fs.readFileSync(path.join(root, "src/services/passkey.service.ts"), "utf8")
  const socket = fs.readFileSync(path.join(root, "src/socket/io.ts"), "utf8")
  const server = fs.readFileSync(path.join(root, "server.ts"), "utf8")
  assert.match(auth, /requireJwtSecret\(\)/)
  assert.match(auth, /algorithms: \["HS256"\]/)
  assert.match(auth, /payload\.purpose !== undefined/)
  assert.match(passkey, /requireJwtSecret\(\)/)
  assert.match(passkey, /algorithms: \["HS256"\]/)
  assert.match(socket, /requireJwtSecret\(\)/)
  assert.match(socket, /payload\.purpose !== undefined/)
  assert.match(server, /requireJwtSecret\(\)/)
})

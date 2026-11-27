import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { childPanelEnabled, childAccent, childBrand, normalizeChildSlug, normalizeChildDomain,
  dnsProofName, dnsProofMatches } from "../src/lib/smm/child-panel.ts"
const src = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")
test("A11 Child Panel disabled by default", () => {
  assert.equal(childPanelEnabled(undefined), false)
  assert.equal(childPanelEnabled("false"), false)
  assert.equal(childPanelEnabled("true"), true)
  assert.match(src(".env.example"), /SMM_CHILD_PANEL_ENABLED=false/)
})
test("A11 validates subdomains, disallows local hosts and URL tricks", () => {
  assert.equal(normalizeChildDomain(" Panel.Example.COM. "), "panel.example.com")
  for (const value of ["localhost", "panel.local", "panel.example.test", "panel.internal", "127.0.0.1", "https://panel.example.com", "panel.example.com:443", "panel.example.com/path", "user@panel.example.com", "a..example.com", "www.example.com", "x.com"]) {
    assert.throws(() => normalizeChildDomain(value), undefined, value)
  }
})
test("A11 slug and brand cannot inject HTML, JSX or unsafe paths", () => {
  assert.equal(normalizeChildSlug("  My-Panel "), "my-panel")
  assert.equal(childBrand("  Cửa hàng   SMM "), "Cửa hàng SMM")
  assert.equal(childAccent("teal"), "teal")
  for (const slug of ["..", "../../admin", "x", "a--b", "a_b", "A@@!"]) assert.throws(() => normalizeChildSlug(slug))
  for (const name of ["", " <script>", "Hi\nthere"]) assert.throws(() => childBrand(name))
  assert.throws(() => childAccent("javascript:alert(1)"))
})
test("A11 exact TXT proof and DNS record", () => {
  assert.equal(dnsProofName("panel.example.com"), "_vnhost-smm.panel.example.com")
  assert.equal(dnsProofMatches([["vnhost-smm=abc"]], "abc"), true)
  assert.equal(dnsProofMatches([["vnhost-smm=", "abc"]], "abc"), true)
  assert.equal(dnsProofMatches([["prefix-vnhost-smm=abc"]], "abc"), false)
  assert.equal(dnsProofMatches([["vnhost-smm=abcd"]], "abc"), false)
})
test("A11 tenant isolated per account, DNS verification doesn't provision site", () => {
  const model = src("src/models/smm-tenant.model.ts")
  const service = src("src/services/smm/child-panel.service.ts")
  assert.match(model, /ownerId:[^\n]*unique: true/)
  assert.match(model, /domain:[^\n]*unique: true/)
  assert.match(model, /slug:[^\n]*unique: true/)
  assert.match(model, /proofToken:[^\n]*select: false/)
  assert.match(service, /randomBytes\(24\)/)
  assert.match(service, /resolveTxt\(dnsProofName\(row.domain\)\)/)
  assert.match(service, /ownerId: oid\(ownerId\), domain: row.domain/)
  assert.doesNotMatch(service, /vercel\.com|cloudflare\.com|SSL_CERT|createDeployment|setDomain|createDnsRecord/)
  assert.match(src("src/trpc/routers/smm.router.ts"), /saveChildPanel: protectedProcedure/)
})
test("A11 admin can only suspend with tenant.review and cannot receive TXT token", () => {
  const service = src("src/services/smm/child-panel.service.ts")
  assert.match(service, /assertSmmAdminPermission\(adminId, "tenant.review"\)/)
  assert.match(service, /state: "SUSPENDED"/)
  assert.match(service, /\.select\("ownerId slug brandName accent domain state verifiedAt updatedAt"\)/)
  assert.match(src("src/trpc/routers/admin-smm.router.ts"), /suspendChildPanel: adminProcedure/)
})
test("P21 existing saved P20 menu retains order and new routes default hidden", async () => {
  const { defaultSmmMenu, upgradeLegacySmmMenu } = await import("../src/lib/smm/menu.ts")
  const fresh = defaultSmmMenu()
  assert.equal(fresh.entries.find(x => x.key === "child")?.enabled, false)
  assert.equal(fresh.entries.find(x => x.key === "support")?.enabled, false)
  const old = { accent: "teal", entries: [...fresh.entries.slice(0, 7)].reverse() }
  const upgraded = upgradeLegacySmmMenu(old)
  assert.equal(upgraded.entries[0].key, old.entries[0].key)
  assert.equal(upgraded.entries.length, 9)
  assert.equal(upgraded.entries[7].enabled, false)
  assert.equal(upgraded.entries[8].enabled, false)
  assert.throws(() => upgradeLegacySmmMenu({ accent: "teal", entries: old.entries.slice(1) }))
})

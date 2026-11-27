import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { defaultSmmMenu, validateSmmMenu, visibleSmmMenu, SMM_MENU_ITEMS } from "../src/lib/smm/menu.ts"
const src = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")
test("X06 only fixed SMM routes are configurable", () => {
  const menu = defaultSmmMenu()
  assert.equal(menu.entries.length, SMM_MENU_ITEMS.length)
  assert.ok(visibleSmmMenu(menu).every(x => x.href.startsWith("/smm")))
  assert.equal(menu.entries.find(x => x.key === "catalog")?.enabled, true)
})
test("X06 rejects hidden catalog, duplicated menu entries, invalid theme and extra URLs", () => {
  const defaultMenu = defaultSmmMenu()
  assert.throws(() => validateSmmMenu({ ...defaultMenu, entries: defaultMenu.entries.map(e => e.key === "catalog" ? { ...e, enabled: false } : e) }))
  assert.throws(() => validateSmmMenu({ ...defaultMenu, entries: [defaultMenu.entries[0], ...defaultMenu.entries.slice(0, -1)] }))
  assert.throws(() => validateSmmMenu({ ...defaultMenu, accent: "javascript:alert(1)" }))
  assert.throws(() => validateSmmMenu({ ...defaultMenu, entries: [...defaultMenu.entries, { key: "evil", enabled: true }] }))
  const reordered = { ...defaultMenu, entries: [...defaultMenu.entries].reverse() }
  assert.equal(visibleSmmMenu(reordered).at(-1)?.href, "/smm")
})
test("X06 menu writes use SMM RBAC and cannot edit whole-site menu", () => {
  const admin = src("src/trpc/routers/admin-smm.router.ts")
  assert.match(admin, /saveMenuConfig:/)
  assert.match(admin, /"access.manage"/)
  assert.match(src("src/services/smm/menu.service.ts"), /SMM_MENU_CONFIG_ENABLED/)
  assert.doesNotMatch(src("src/services/smm/menu.service.ts"), /adminNavSections|siteOptions/)
})

import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { canSmmAdminAccess, canAssignSmmAdminRole, smmAdminRolePermissions } from "../src/lib/smm/admin-rbac.ts"
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")

test("X04 denies SMM permissions to non-admin regardless of role", () => {
  assert.equal(canSmmAdminAccess(false, "OWNER", "access.manage"), false)
  assert.equal(canSmmAdminAccess(false, "OPERATIONS", "orders.review"), false)
})
test("X04 existing VNHOST admins stay compatible without explicit assignment", () => {
  assert.equal(canSmmAdminAccess(true, null, "catalog.write"), true)
  assert.equal(canSmmAdminAccess(true, null, "access.manage"), true)
})
test("X04 delegated roles are least privilege and fail closed", () => {
  assert.equal(canSmmAdminAccess(true, "AUDITOR", "reports.read"), true)
  assert.equal(canSmmAdminAccess(true, "AUDITOR", "catalog.write"), false)
  assert.equal(canSmmAdminAccess(true, "SUPPORT", "aftercare.review"), true)
  assert.equal(canSmmAdminAccess(true, "SUPPORT", "pricing.write"), false)
  assert.equal(canSmmAdminAccess(true, "MANAGER", "access.manage"), false)
  assert.equal(smmAdminRolePermissions("OWNER").includes("access.manage"), true)
})
test("X04 forbids self assignment, non-admin target, and assigning OWNER", () => {
  assert.equal(canAssignSmmAdminRole(true, null, true, "a", "a", "SUPPORT"), false)
  assert.equal(canAssignSmmAdminRole(true, null, false, "a", "b", "SUPPORT"), false)
  assert.equal(canAssignSmmAdminRole(true, null, true, "a", "b", "OWNER"), false)
  assert.equal(canAssignSmmAdminRole(true, "SUPPORT", true, "a", "b", "AUDITOR"), false)
  assert.equal(canAssignSmmAdminRole(true, null, true, "a", "b", "AUDITOR"), true)
})
test("X04 SMM tRPC routes enforce permissions on server", () => {
  const route = source("src/trpc/routers/admin-smm.router.ts")
  for (const rule of ["catalog.read", "catalog.write", "pricing.write", "reports.read", "aftercare.review", "orders.review", "access.manage"]) {
    assert.ok(route.includes(`assertSmmAdminPermission(String(ctx.user._id), "${rule}")`))
  }
  assert.match(source("src/services/smm/admin-rbac.service.ts"), /user\?\.admin !== 1/)
})

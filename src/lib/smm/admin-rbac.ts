/** SMM-only permissions, never grant non-admin users VNHOST administrator access. */
export const SMM_ADMIN_ROLES = ["OWNER", "MANAGER", "OPERATIONS", "SUPPORT", "AUDITOR"] as const
export type SmmAdminRole = typeof SMM_ADMIN_ROLES[number]
export const SMM_ADMIN_PERMISSIONS = [
  "catalog.read", "catalog.write", "pricing.read", "pricing.write",
  "orders.read", "orders.review", "aftercare.review", "reports.read",
  "notification.read", "access.manage", "import.preview", "tenant.review", "support.view",
] as const
export type SmmAdminPermission = typeof SMM_ADMIN_PERMISSIONS[number]
const rolePermissions: Record<SmmAdminRole, readonly SmmAdminPermission[]> = {
  OWNER: SMM_ADMIN_PERMISSIONS,
  MANAGER: SMM_ADMIN_PERMISSIONS.filter(p => p !== "access.manage"),
  OPERATIONS: ["catalog.read", "catalog.write", "pricing.read", "orders.read", "orders.review", "aftercare.review", "notification.read", "tenant.review"],
  SUPPORT: ["catalog.read", "orders.read", "aftercare.review", "notification.read", "support.view"],
  AUDITOR: ["catalog.read", "pricing.read", "orders.read", "reports.read", "notification.read", "import.preview"],
}
/** Existing admin accounts without an explicit assignment retain pre-migration access.
 * Scope never extends outside the existing VNHOST `admin === 1` condition. */
export function canSmmAdminAccess(isVnhostAdmin: boolean, assignedRole: SmmAdminRole | null,
  permission: SmmAdminPermission): boolean {
  if (!isVnhostAdmin) return false
  const role = assignedRole ?? "OWNER"
  return rolePermissions[role]?.includes(permission) === true
}
export function canAssignSmmAdminRole(actorIsAdmin: boolean, actorRole: SmmAdminRole | null,
  targetIsAdmin: boolean, actorUserId: string, targetUserId: string, newRole: SmmAdminRole) {
  return actorIsAdmin && targetIsAdmin && canSmmAdminAccess(true, actorRole, "access.manage") &&
    actorUserId !== targetUserId && newRole !== "OWNER" && SMM_ADMIN_ROLES.includes(newRole)
}
export function smmAdminRolePermissions(role: SmmAdminRole) { return [...(rolePermissions[role] ?? [])] }

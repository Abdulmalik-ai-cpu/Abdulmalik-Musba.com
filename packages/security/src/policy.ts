import { AuthorizationError } from './errors';

/**
 * Authorization (§35). One role exists today, but permissions are declared explicitly so adding
 * a role later is a mapping change rather than a rewrite of every call site.
 */
export const adminRoleValues = ['SUPER_ADMIN'] as const;
export type AdminRole = (typeof adminRoleValues)[number];

export const permissionValues = [
  'admin.access',
  'audit.read',
  'content.read',
  'content.write',
  'content.publish',
  'media.upload',
  'security.manage',
  'settings.write',
  'contact.read',
  'contact.write',
  'analytics.read',
  'integrations.manage',
] as const;
export type Permission = (typeof permissionValues)[number];

export class AdminPrincipal {
  constructor(
    readonly userId: string,
    readonly email: string,
    readonly role: AdminRole,
  ) {}
}

const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  // The single Super Admin owns every capability (§6). A new role must state its own list.
  SUPER_ADMIN: permissionValues,
};

export function permissionsFor(role: AdminRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function can(role: AdminRole, permission: Permission): boolean {
  const granted: readonly Permission[] = ROLE_PERMISSIONS[role] ?? [];
  return granted.includes(permission);
}

export function assertCan(role: AdminRole, permission: Permission): void {
  if (!can(role, permission)) {
    throw new AuthorizationError(`Role ${role} cannot ${permission}`);
  }
}

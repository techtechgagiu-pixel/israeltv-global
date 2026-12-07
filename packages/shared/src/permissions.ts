import type { Role } from './enums';

export const PERMISSIONS = [
  'channels:read', 'channels:write', 'sources:write', 'epg:write', 'licenses:write',
  'users:read', 'users:write', 'subscriptions:read', 'subscriptions:write',
  'health:read', 'analytics:read', 'flags:write', 'notifications:write',
  'audit:read', 'reports:export', 'roles:write',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const content: Permission[] = ['channels:read', 'channels:write', 'sources:write', 'epg:write', 'licenses:write', 'health:read'];
const support: Permission[] = ['channels:read', 'users:read', 'subscriptions:read', 'health:read'];
const analyst: Permission[] = ['channels:read', 'health:read', 'analytics:read', 'reports:export', 'subscriptions:read'];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  user: [],
  support,
  analyst,
  content_manager: content,
  admin: PERMISSIONS.filter((p) => p !== 'roles:write'),
  super_admin: PERMISSIONS,
};

export const can = (role: Role, perm: Permission): boolean => ROLE_PERMISSIONS[role].includes(perm);
export const isStaff = (role: Role): boolean => role !== 'user';

/** Role and permission model. Roles map to permissions; permissions gate APIs. */

export const ROLES = [
  "owner",
  "admin",
  "announcer",
  "moderator",
  "supporter",
  "veteran",
  "member",
  "guest",
] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "catalog.read",
  "catalog.write",
  "tracker.read",
  "tracker.sync",
  "era.manage",
  "artwork.manage",
  "lyrics.manage",
  "announcement.read",
  "announcement.write",
  "announcement.publish",
  "user.moderate",
  "user.manage_roles",
  "report.review",
  "analytics.read",
  "audit.read",
  "settings.manage",
  "flags.manage",
  "jam.moderate",
  "community.post",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL: Permission[] = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: ALL,
  admin: [
    "catalog.read",
    "catalog.write",
    "tracker.read",
    "tracker.sync",
    "era.manage",
    "artwork.manage",
    "lyrics.manage",
    "announcement.read",
    "announcement.write",
    "announcement.publish",
    "user.moderate",
    "report.review",
    "analytics.read",
    "audit.read",
    "jam.moderate",
    "community.post",
  ],
  announcer: ["announcement.read", "announcement.write", "announcement.publish", "catalog.read", "community.post"],
  moderator: ["catalog.read", "announcement.read", "user.moderate", "report.review", "lyrics.manage", "community.post", "jam.moderate"],
  supporter: ["catalog.read", "announcement.read", "community.post"],
  veteran: ["catalog.read", "announcement.read", "community.post"],
  member: ["catalog.read", "announcement.read", "community.post"],
  guest: ["catalog.read", "announcement.read"],
};

export const ROLE_RANK: Record<Role, number> = {
  owner: 100,
  admin: 80,
  announcer: 60,
  moderator: 55,
  supporter: 30,
  veteran: 20,
  member: 10,
  guest: 0,
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  announcer: "Announcer",
  moderator: "Moderator",
  supporter: "Supporter",
  veteran: "Veteran",
  member: "Member",
  guest: "Guest",
};

export function hasPermission(role: Role, extra: string[], permission: Permission): boolean {
  if (role === "owner") return true;
  if (extra?.includes(permission)) return true;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/** Roles a user may hand out. Nobody can grant a role above their own rank. */
export function assignableRoles(actorRole: Role): Role[] {
  const rank = ROLE_RANK[actorRole] ?? 0;
  return ROLES.filter((r) => r !== "owner" && ROLE_RANK[r] < rank);
}

export function canManageRole(actorRole: Role, targetRole: Role): boolean {
  if (actorRole !== "owner" && targetRole === "owner") return false;
  return ROLE_RANK[actorRole] > ROLE_RANK[targetRole];
}

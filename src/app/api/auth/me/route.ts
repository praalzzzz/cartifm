import { getSessionUser } from "@/lib/server/auth";
import { handler, ok } from "@/lib/server/http";
import { ROLE_PERMISSIONS, type Role } from "@/lib/rbac";

export async function GET() {
  return handler(async () => {
    const user = await getSessionUser();
    if (!user) return ok({ user: null });
    return ok({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        bio: user.bio,
        role: user.role,
        avatar: user.avatar_path,
        email: user.email,
        privacy: user.privacy,
        permissions: [...(ROLE_PERMISSIONS[user.role as Role] ?? []), ...user.permissions_extra],
        createdAt: user.created_at,
      },
    });
  });
}

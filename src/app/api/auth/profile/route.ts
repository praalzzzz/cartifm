import { body, fail, handler, ok, str } from "@/lib/server/http";
import { audit, requireUser } from "@/lib/server/auth";
import { get, run } from "@/lib/server/db";

export async function PATCH(request: Request) {
  return handler(async () => {
    const user = await requireUser();
    const data = await body(request);
    const displayName = str(data.displayName, 40);
    const bio = str(data.bio, 400);
    const privacyInput = (data.privacy ?? {}) as Record<string, unknown>;
    const current = get<{ privacy: string }>("SELECT privacy FROM users WHERE id = ?", [user.id]);
    let privacy: Record<string, boolean> = {};
    try {
      privacy = JSON.parse(current?.privacy ?? "{}");
    } catch {
      privacy = {};
    }
    for (const key of ["publicProfile", "publicActivity", "discordRpc", "hideSongTitle", "hideEra"]) {
      if (typeof privacyInput[key] === "boolean") privacy[key] = privacyInput[key] as boolean;
    }
    const avatar = str(data.avatar, 300);
    if (avatar && !/^(https?:\/\/|\/media\/|\/api\/artwork\/|data:image\/)/.test(avatar)) return fail(400, "Avatar must be an uploaded file or an https URL.");

    run("UPDATE users SET display_name = ?, bio = ?, privacy = ?, avatar_path = COALESCE(?, avatar_path), is_public = ? WHERE id = ?", [
      displayName || user.username,
      bio,
      JSON.stringify(privacy),
      avatar || null,
      privacy.publicProfile === false ? 0 : 1,
      user.id,
    ]);
    audit(user.id, "profile.update", `user:${user.id}`);
    return ok({ ok: true });
  });
}

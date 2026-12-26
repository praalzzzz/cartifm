import { handler, ok } from "@/lib/server/http";
import { getSessionUser } from "@/lib/server/auth";
import { likesFor } from "@/lib/server/songs";

export async function GET() {
  return handler(async () => {
    const user = await getSessionUser();
    return ok({ liked: user ? likesFor(user.id) : [] });
  });
}

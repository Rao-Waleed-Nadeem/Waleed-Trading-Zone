import { getConfiguredOAuthProviders } from "@/core/auth/providers";
import { resolveRequestAuth } from "@/core/auth/resolver";
import { getDb } from "@/core/db/client";
import { users } from "@/core/db/schema/auth";
import { withHandler } from "@/core/http/withHandler";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export const GET = withHandler(
  {
    auth: "user",
    authResolver: (req) => resolveRequestAuth(req),
    rateLimit: { limit: 60, windowMs: 60_000, keyPrefix: "me:profile" },
  },
  async ({ auth }) => {
    const db = getDb();
    let profile: { id: string; name: string | null; email: string | null; image: string | null } = {
      id: auth!.userId,
      name: null,
      email: auth!.email ?? null,
      image: null,
    };

    if (db) {
      const rows = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          image: users.image,
        })
        .from(users)
        .where(eq(users.id, auth!.userId))
        .limit(1);

      if (rows[0]) {
        profile = rows[0];
      }
    }

    return {
      user: profile,
      providers: getConfiguredOAuthProviders(),
    };
  }
);

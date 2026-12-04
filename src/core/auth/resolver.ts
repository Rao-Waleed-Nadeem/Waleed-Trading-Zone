import { getEnv } from "@/core/config/env";
import type { AuthSession } from "@/core/http/withHandler";

/**
 * Resolves the authenticated Auth.js v5 session for protected API v1 routes.
 * Dynamically imports `nextAuth` only when `AUTH_SECRET` is configured so unit
 * tests and offline/logged-out builds stay lightweight and deterministic.
 */
export async function resolveRequestAuth(_req?: Request): Promise<AuthSession | null> {
  void _req;
  const env = getEnv();
  if (!env.AUTH_SECRET) {
    return null;
  }

  try {
    const { getAuthSession } = await import("./nextAuth");
    const session = await getAuthSession();
    const userId = session?.user?.id;
    if (typeof userId !== "string" || userId.length === 0) {
      return null;
    }

    return {
      userId,
      email: session?.user?.email ?? null,
      source: "session",
    };
  } catch {
    return null;
  }
}

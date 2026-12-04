import type { Session } from "next-auth";
import { signIn, signOut } from "next-auth/react";

export interface AuthStatusSnapshot {
  authenticated: boolean;
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  providers: {
    github: boolean;
    google: boolean;
  };
  loading: boolean;
}

export async function fetchClientAuthStatus(fetchImpl?: typeof fetch): Promise<AuthStatusSnapshot> {
  const fetchFn = fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
  if (!fetchFn) {
    return {
      authenticated: false,
      user: null,
      providers: { github: false, google: false },
      loading: false,
    };
  }

  try {
    const [sessionRes, providersRes] = await Promise.all([
      fetchFn("/api/auth/session", { cache: "no-store" }),
      fetchFn("/api/auth/providers", { cache: "no-store" }),
    ]);

    const sessionJson = (
      sessionRes.ok ? await sessionRes.json().catch(() => null) : null
    ) as Session | null;

    const providersJson = (
      providersRes.ok ? await providersRes.json().catch(() => ({})) : {}
    ) as Record<string, unknown>;

    const userId = sessionJson?.user?.id;
    const authenticated = typeof userId === "string" && userId.length > 0;

    return {
      authenticated,
      user: authenticated
        ? {
            id: userId,
            name: sessionJson?.user?.name ?? null,
            email: sessionJson?.user?.email ?? null,
            image: sessionJson?.user?.image ?? null,
          }
        : null,
      providers: {
        github: "github" in providersJson,
        google: "google" in providersJson,
      },
      loading: false,
    };
  } catch {
    return {
      authenticated: false,
      user: null,
      providers: { github: false, google: false },
      loading: false,
    };
  }
}

export async function signInWithOAuthProvider(provider: "github" | "google"): Promise<void> {
  await signIn(provider, { redirectTo: "/accounts" });
}

export async function signOutSession(): Promise<void> {
  await signOut({ redirectTo: "/accounts" });
}

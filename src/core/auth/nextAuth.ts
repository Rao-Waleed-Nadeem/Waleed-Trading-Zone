import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth, { type NextAuthConfig } from "next-auth";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { accountsOauth, sessions, users, verificationTokens } from "@/core/db/schema/auth";

export function buildNextAuthConfig(): NextAuthConfig {
  const env = getEnv();
  const db = getDb();
  const providers: NextAuthConfig["providers"] = [];

  if (env.AUTH_GITHUB_ID && env.AUTH_GITHUB_SECRET) {
    providers.push(
      GitHub({
        clientId: env.AUTH_GITHUB_ID,
        clientSecret: env.AUTH_GITHUB_SECRET,
      })
    );
  }

  if (env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET) {
    providers.push(
      Google({
        clientId: env.AUTH_GOOGLE_ID,
        clientSecret: env.AUTH_GOOGLE_SECRET,
      })
    );
  }

  return {
    adapter: db
      ? DrizzleAdapter(db, {
          usersTable: users,
          accountsTable: accountsOauth,
          sessionsTable: sessions,
          verificationTokensTable: verificationTokens,
        })
      : undefined,
    secret: env.AUTH_SECRET,
    trustHost: true,
    session: {
      strategy: "jwt",
    },
    providers,
    pages: {
      signIn: "/accounts",
    },
    callbacks: {
      jwt({ token, user }) {
        if (user?.id) {
          token.sub = user.id;
        }
        return token;
      },
      session({ session, token }) {
        if (session.user && typeof token.sub === "string" && token.sub.length > 0) {
          session.user.id = token.sub;
        }
        return session;
      },
    },
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => buildNextAuthConfig());

export async function getAuthSession() {
  return auth();
}

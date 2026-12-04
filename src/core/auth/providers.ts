import { getEnv } from "@/core/config/env";

export interface ConfiguredOAuthProviders {
  github: boolean;
  google: boolean;
}

export function getConfiguredOAuthProviders(): ConfiguredOAuthProviders {
  const env = getEnv();
  return {
    github: Boolean(env.AUTH_GITHUB_ID && env.AUTH_GITHUB_SECRET),
    google: Boolean(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET),
  };
}

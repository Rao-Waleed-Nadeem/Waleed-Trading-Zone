import { afterEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/core/config/env";
import { getConfiguredOAuthProviders } from "./providers";
import { resolveRequestAuth } from "./resolver";

describe("core auth helpers", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  it("reports configured OAuth providers safely without leaking secrets", () => {
    delete process.env.AUTH_GITHUB_ID;
    delete process.env.AUTH_GITHUB_SECRET;
    delete process.env.AUTH_GOOGLE_ID;
    delete process.env.AUTH_GOOGLE_SECRET;
    resetEnvCache();

    expect(getConfiguredOAuthProviders()).toEqual({ github: false, google: false });

    process.env.AUTH_GITHUB_ID = "gh-id";
    process.env.AUTH_GITHUB_SECRET = "gh-secret";
    resetEnvCache();

    expect(getConfiguredOAuthProviders()).toEqual({ github: true, google: false });
  });

  it("returns null from resolveRequestAuth when AUTH_SECRET is absent", async () => {
    delete process.env.AUTH_SECRET;
    resetEnvCache();

    const session = await resolveRequestAuth(new Request("http://localhost/api/v1/me"));
    expect(session).toBeNull();
  });
});

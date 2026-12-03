import { afterEach, describe, expect, it } from "vitest";
import { getEnv, parseEnv, resetEnvCache } from "./env";

describe("env config", () => {
  afterEach(() => {
    resetEnvCache();
  });

  it("parses empty/minimal environment with defaults", () => {
    const parsed = parseEnv({});
    expect(parsed.NODE_ENV).toBe("development");
    expect(parsed.DATABASE_URL).toBeUndefined();
    expect(parsed.NEXT_PUBLIC_APP_URL).toBeUndefined();
  });

  it("treats empty string variables as undefined", () => {
    const parsed = parseEnv({
      NEXT_PUBLIC_APP_URL: "",
      DATABASE_URL: "   ",
      AUTH_SECRET: "",
      TWELVEDATA_KEY: "",
    });

    expect(parsed.NEXT_PUBLIC_APP_URL).toBeUndefined();
    expect(parsed.DATABASE_URL).toBeUndefined();
    expect(parsed.AUTH_SECRET).toBeUndefined();
    expect(parsed.TWELVEDATA_KEY).toBeUndefined();
  });

  it("accepts valid URLs and secrets", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      NEXT_PUBLIC_APP_URL: "https://waleed-trading-zone.vercel.app",
      DATABASE_URL: "postgresql://user:pass@host/db?sslmode=require",
      AUTH_SECRET: "a-very-long-secret-string-for-auth",
      VERCEL_REGION: "sin1",
    });

    expect(parsed.NODE_ENV).toBe("production");
    expect(parsed.NEXT_PUBLIC_APP_URL).toBe("https://waleed-trading-zone.vercel.app");
    expect(parsed.VERCEL_REGION).toBe("sin1");
  });

  it("rejects malformed DATABASE_URL or NEXT_PUBLIC_APP_URL or short AUTH_SECRET", () => {
    expect(() => parseEnv({ NEXT_PUBLIC_APP_URL: "not-a-url" })).toThrow(
      /Invalid environment configuration/
    );
    expect(() => parseEnv({ DATABASE_URL: "mysql://localhost/db" })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET/);
  });

  it("caches getEnv() until resetEnvCache() is called", () => {
    const envA = getEnv();
    const envB = getEnv();
    expect(envA).toBe(envB);

    resetEnvCache();
    const envC = getEnv();
    expect(envC).toEqual(envA);
  });
});

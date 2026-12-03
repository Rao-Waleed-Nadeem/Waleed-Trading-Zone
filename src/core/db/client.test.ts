import { afterEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/core/config/env";
import { pingDatabase, resetDbCache, type AppDatabase } from "./client";

describe("database client & pingDatabase", () => {
  afterEach(() => {
    resetDbCache();
    resetEnvCache();
  });

  it("returns unconfigured when db instance is null", async () => {
    const res = await pingDatabase(null);
    expect(res).toEqual({ status: "unconfigured" });
  });

  it("returns ok with latencyMs when SELECT 1 succeeds", async () => {
    const fakeDb = {
      execute: vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }] }),
    } as unknown as AppDatabase;

    const res = await pingDatabase(fakeDb);
    expect(res.status).toBe("ok");
    if (res.status === "ok") {
      expect(typeof res.latencyMs).toBe("number");
      expect(res.latencyMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("returns error when query throws", async () => {
    const fakeDb = {
      execute: vi.fn().mockRejectedValue(new Error("connection refused")),
    } as unknown as AppDatabase;

    const res = await pingDatabase(fakeDb);
    expect(res).toEqual({ status: "error", message: "connection refused" });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import * as authResolver from "@/core/auth/resolver";
import { GET } from "./route";

describe("GET /api/v1/me", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 UNAUTHENTICATED when no session is active", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue(null);

    const res = await GET(new Request("http://localhost/api/v1/me"));
    expect(res.status).toBe(401);

    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("UNAUTHENTICATED");
  });

  it("returns user profile when authenticated", async () => {
    vi.spyOn(authResolver, "resolveRequestAuth").mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      email: "waleed@example.com",
      source: "session",
    });

    const res = await GET(new Request("http://localhost/api/v1/me"));
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      ok: boolean;
      data: { user: { id: string; email: string | null } };
    };
    expect(body.ok).toBe(true);
    expect(body.data.user.id).toBe("00000000-0000-4000-8000-000000000001");
    expect(body.data.user.email).toBe("waleed@example.com");
  });
});

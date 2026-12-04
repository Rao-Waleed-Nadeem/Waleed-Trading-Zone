import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildOpenApiDocument } from "./openapi";

describe("OpenAPI generator stub", () => {
  it("includes core system routes (/health and /openapi.json)", () => {
    const doc = buildOpenApiDocument({ version: "0.1.0" });
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.info.title).toBe("Waleed Trading Zone API");
    expect(doc.servers).toEqual([{ url: "/api/v1", description: "API v1" }]);
    expect(doc.paths["/health"]?.get).toBeDefined();
    expect(doc.paths["/openapi.json"]?.get).toBeDefined();
  });

  it("converts Zod query, body, path params, and auth into OpenAPI paths", () => {
    const doc = buildOpenApiDocument({
      routes: [
        {
          method: "POST",
          path: "/instruments/{id}/lookup",
          summary: "Lookup instrument",
          tags: ["Instruments"],
          auth: "user",
          querySchema: z.object({ limit: z.number().int().optional() }),
          bodySchema: z.object({ query: z.string().min(1) }),
          responseSchema: z.object({ count: z.number() }),
        },
      ],
    });

    const postOp = doc.paths["/instruments/{id}/lookup"]?.post as {
      parameters: Array<{ name: string; in: string }>;
      security: Array<Record<string, unknown>>;
      requestBody: unknown;
    };

    expect(postOp).toBeDefined();
    expect(postOp.parameters.map((p) => `${p.in}:${p.name}`)).toEqual(["path:id", "query:limit"]);
    expect(postOp.security).toEqual([{ bearerAuth: [] }]);
    expect(postOp.requestBody).toBeDefined();
  });

  it("includes all active v1 endpoints from enabled modules and omits disabled stubs", () => {
    const doc = buildOpenApiDocument();
    const expectedPaths = [
      "/health",
      "/openapi.json",
      "/risk/calculate",
      "/instruments",
      "/instruments/catalog",
      "/instruments/lookup",
      "/instruments/{id}",
      "/instruments/{id}/override",
      "/prices",
      "/fx/rates",
      "/accounts",
      "/accounts/{id}",
      "/broker-profiles",
      "/me",
      "/sync",
    ];

    for (const path of expectedPaths) {
      expect(doc.paths[path], `Missing OpenAPI path ${path}`).toBeDefined();
    }
    expect(doc.paths["/trades"]).toBeUndefined();
    expect(doc.paths["/analytics/summary"]).toBeUndefined();
  });
});

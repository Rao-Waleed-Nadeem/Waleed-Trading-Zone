import { z } from "zod";
import { moduleRegistry } from "@/modules/registry";
import type { ModuleRouteMeta } from "@/modules/types";

export interface OpenApiDocument {
  openapi: "3.1.0";
  info: {
    title: string;
    version: string;
    description: string;
  };
  servers: Array<{ url: string; description?: string }>;
  paths: Record<string, Record<string, unknown>>;
  components: {
    schemas: Record<string, unknown>;
    securitySchemes: Record<string, unknown>;
  };
}

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  version: z.string(),
  region: z.string(),
  db: z.object({
    status: z.enum(["ok", "unconfigured", "error"]),
    latencyMs: z.number().optional(),
    message: z.string().optional(),
  }),
  timestamp: z.string(),
});

export const coreApiRoutes: readonly ModuleRouteMeta[] = [
  {
    method: "GET",
    path: "/health",
    summary: "Service health check",
    tags: ["System"],
    auth: "public",
    responseSchema: healthResponseSchema,
  },
  {
    method: "GET",
    path: "/openapi.json",
    summary: "Generated OpenAPI 3.1 specification",
    tags: ["System"],
    auth: "public",
  },
];

function toJsonSchemaObject(schema: z.ZodType): Record<string, unknown> {
  const generated = z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<string, unknown>;
  delete generated.$schema;
  return generated;
}

function buildQueryParameters(querySchema?: z.ZodType): Array<Record<string, unknown>> {
  if (!querySchema) {
    return [];
  }

  const jsonSchema = toJsonSchemaObject(querySchema);
  const properties = jsonSchema.properties;
  if (!properties || typeof properties !== "object") {
    return [];
  }

  const requiredSet = new Set(
    Array.isArray(jsonSchema.required)
      ? jsonSchema.required.filter((item): item is string => typeof item === "string")
      : []
  );

  return Object.entries(properties as Record<string, unknown>).map(([name, propSchema]) => ({
    name,
    in: "query",
    required: requiredSet.has(name),
    schema: propSchema,
  }));
}

function buildSuccessEnvelopeSchema(dataSchema?: z.ZodType): Record<string, unknown> {
  return {
    type: "object",
    required: ["ok", "data", "meta"],
    properties: {
      ok: { type: "boolean", const: true },
      data: dataSchema ? toJsonSchemaObject(dataSchema) : { type: "object" },
      meta: {
        type: "object",
        required: ["requestId"],
        properties: {
          requestId: { type: "string" },
          cached: { type: "boolean" },
        },
      },
    },
  };
}

function extractPathParameters(path: string): Array<Record<string, unknown>> {
  const matches = path.matchAll(/\{([^}]+)\}/g);
  const params: Array<Record<string, unknown>> = [];
  for (const match of matches) {
    const name = match[1];
    if (name) {
      params.push({
        name,
        in: "path",
        required: true,
        schema: { type: "string" },
      });
    }
  }
  return params;
}

export interface BuildOpenApiOptions {
  version?: string;
  routes?: readonly ModuleRouteMeta[];
}

export function buildOpenApiDocument(options: BuildOpenApiOptions = {}): OpenApiDocument {
  const allRoutes = options.routes ?? [...coreApiRoutes, ...moduleRegistry.getRoutes()];
  const paths: Record<string, Record<string, unknown>> = {};

  for (const route of allRoutes) {
    const normalizedPath = route.path.startsWith("/") ? route.path : `/${route.path}`;
    const methodKey = route.method.toLowerCase();
    const pathEntry = (paths[normalizedPath] ??= {});

    const parameters = [
      ...extractPathParameters(normalizedPath),
      ...buildQueryParameters(route.querySchema),
    ];

    const operation: Record<string, unknown> = {
      summary: route.summary,
      ...(route.description ? { description: route.description } : {}),
      ...(route.tags && route.tags.length > 0 ? { tags: route.tags } : {}),
      ...(parameters.length > 0 ? { parameters } : {}),
      ...(route.auth === "user" ? { security: [{ bearerAuth: [] }] } : {}),
      responses: {
        "200": {
          description: "Success",
          content: {
            "application/json": {
              schema:
                normalizedPath === "/openapi.json"
                  ? { type: "object" }
                  : buildSuccessEnvelopeSchema(route.responseSchema),
            },
          },
        },
        "400": {
          description: "Validation or request error",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ApiError" },
            },
          },
        },
      },
    };

    if (route.bodySchema) {
      operation.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema: toJsonSchemaObject(route.bodySchema),
          },
        },
      };
    }

    pathEntry[methodKey] = operation;
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Waleed Trading Zone API",
      version: options.version ?? process.env.npm_package_version ?? "0.1.0",
      description: "Versioned REST API for Waleed Trading Zone.",
    },
    servers: [{ url: "/api/v1", description: "API v1" }],
    paths,
    components: {
      schemas: {
        ApiError: {
          type: "object",
          required: ["ok", "error", "meta"],
          properties: {
            ok: { type: "boolean", const: false },
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                details: {
                  type: "array",
                  items: { type: "object" },
                },
              },
            },
            meta: {
              type: "object",
              required: ["requestId"],
              properties: {
                requestId: { type: "string" },
              },
            },
          },
        },
      },
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Reserved API key authentication",
        },
      },
    },
  };
}

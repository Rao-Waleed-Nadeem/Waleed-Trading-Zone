import type { z } from "zod";
import type { AuthMode } from "@/core/http/withHandler";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ModuleRouteMeta {
  method: HttpMethod;
  /** Path relative to /api/v1 (e.g. "/health" or "/instruments/{id}") */
  path: string;
  summary: string;
  description?: string;
  tags?: string[];
  auth: AuthMode;
  querySchema?: z.ZodType;
  bodySchema?: z.ZodType;
  responseSchema?: z.ZodType;
}

export interface ModuleNavItem {
  id: string;
  label: string;
  href: string;
  icon?: string;
  order?: number;
}

export interface ModuleDescriptor {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  routes: readonly ModuleRouteMeta[];
  navItems?: readonly ModuleNavItem[];
  schema?: Record<string, unknown>;
}

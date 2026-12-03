import { neon } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { getEnv } from "@/core/config/env";
import * as schema from "./schema";

export type AppDatabase = NeonHttpDatabase<typeof schema>;

let cachedUrl: string | undefined;
let cachedDb: AppDatabase | null = null;

export function createDb(databaseUrl: string): AppDatabase {
  const client = neon(databaseUrl);
  return drizzle({ client, schema });
}

export function getDb(): AppDatabase | null {
  const { DATABASE_URL } = getEnv();
  if (!DATABASE_URL) {
    return null;
  }

  if (!cachedDb || cachedUrl !== DATABASE_URL) {
    cachedDb = createDb(DATABASE_URL);
    cachedUrl = DATABASE_URL;
  }

  return cachedDb;
}

export function resetDbCache(): void {
  cachedDb = null;
  cachedUrl = undefined;
}

export type DbPingResult =
  | { status: "ok"; latencyMs: number }
  | { status: "unconfigured" }
  | { status: "error"; message: string };

export async function pingDatabase(dbInstance?: AppDatabase | null): Promise<DbPingResult> {
  const db = dbInstance === undefined ? getDb() : dbInstance;
  if (!db) {
    return { status: "unconfigured" };
  }

  const startedAt = Date.now();
  try {
    await db.execute(sql`SELECT 1`);
    return {
      status: "ok",
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
  } catch (error: unknown) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Database ping failed",
    };
  }
}

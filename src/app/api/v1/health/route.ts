import { getEnv } from "@/core/config/env";
import { pingDatabase } from "@/core/db/client";
import { okResult, withHandler } from "@/core/http/withHandler";

export const dynamic = "force-dynamic";

export const GET = withHandler(
  {
    auth: "public",
    rateLimit: { limit: 120, windowMs: 60_000, keyPrefix: "health" },
  },
  async () => {
    const env = getEnv();
    const region = env.VERCEL_REGION ?? "local";
    const version = process.env.npm_package_version ?? "0.1.0";
    const db = await pingDatabase();
    const status = db.status === "error" ? ("degraded" as const) : ("ok" as const);

    return okResult(
      {
        status,
        version,
        region,
        db,
        timestamp: new Date().toISOString(),
      },
      {
        status: db.status === "error" ? 503 : 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
);

import { getEnv } from "@/core/config/env";
import { okResult, withHandler } from "@/core/http/withHandler";

export const dynamic = "force-dynamic";

export const GET = withHandler({ auth: "public" }, async () => {
  const env = getEnv();
  const region = env.VERCEL_REGION ?? "local";
  const version = process.env.npm_package_version ?? "0.1.0";

  return okResult(
    {
      status: "ok" as const,
      version,
      region,
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
});

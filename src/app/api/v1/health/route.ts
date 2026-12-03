import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = crypto.randomUUID();
  const region = process.env.VERCEL_REGION ?? "local";
  const version = process.env.npm_package_version ?? "0.1.0";

  return NextResponse.json(
    {
      ok: true,
      data: {
        status: "ok",
        version,
        region,
        timestamp: new Date().toISOString(),
      },
      meta: {
        requestId,
        cached: false,
      },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

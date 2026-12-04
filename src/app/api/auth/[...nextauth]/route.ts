import type { NextRequest } from "next/server";
import { handlers } from "@/core/auth/nextAuth";
import { getEnv } from "@/core/config/env";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!getEnv().AUTH_SECRET) {
    if (req.nextUrl.pathname.endsWith("/session")) {
      return Response.json(null, { status: 200 });
    }
    if (req.nextUrl.pathname.endsWith("/providers")) {
      return Response.json({}, { status: 200 });
    }
    return Response.json(
      { error: "AUTH_SECRET is not configured. Sign-in is unavailable until configured." },
      { status: 503 }
    );
  }

  return handlers.GET(req);
}

export async function POST(req: NextRequest) {
  if (!getEnv().AUTH_SECRET) {
    return Response.json(
      { error: "AUTH_SECRET is not configured. Sign-in is unavailable until configured." },
      { status: 503 }
    );
  }

  return handlers.POST(req);
}

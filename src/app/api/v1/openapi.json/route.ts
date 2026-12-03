import { NextResponse } from "next/server";
import { buildOpenApiDocument } from "@/core/http/openapi";
import { withHandler } from "@/core/http/withHandler";

export const dynamic = "force-dynamic";

export const GET = withHandler({ auth: "public" }, async () => {
  const document = buildOpenApiDocument();
  return NextResponse.json(document, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=300",
    },
  });
});

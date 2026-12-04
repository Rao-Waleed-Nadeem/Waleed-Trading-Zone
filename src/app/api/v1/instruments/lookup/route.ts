import { withHandler } from "@/core/http/withHandler";
import { instrumentLookupBodySchema } from "@/modules/instruments/schemas";
import { lookupInstrumentsOnline } from "@/modules/instruments/server/lookupService";

export const dynamic = "force-dynamic";

export const POST = withHandler(
  {
    auth: "public",
    bodySchema: instrumentLookupBodySchema,
    rateLimit: { limit: 30, windowMs: 60_000, keyPrefix: "instruments:lookup" },
  },
  async ({ body }) => {
    return lookupInstrumentsOnline(body.query);
  }
);

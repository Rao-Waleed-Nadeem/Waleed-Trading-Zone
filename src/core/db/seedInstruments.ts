import { sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "./client";
import { instruments } from "./schema";

export const seedInstrumentSchema = z.object({
  symbol: z.string().trim().min(1),
  name: z.string().trim().min(1),
  assetClass: z.enum(["forex", "metal", "index", "energy", "crypto", "stock", "etf", "commodity"]),
  baseCcy: z.string().trim().min(1).nullish(),
  quoteCcy: z.string().trim().min(1),
  contractSize: z.number().positive(),
  pipSize: z.number().positive(),
  digits: z.number().int().min(0).max(12),
  volumeMin: z.number().positive(),
  volumeStep: z.number().positive(),
  volumeMax: z.number().positive(),
  leverageCap: z.number().int().positive().nullish(),
  yahooSymbol: z.string().trim().min(1).nullish(),
  binanceSymbol: z.string().trim().min(1).nullish(),
  source: z.enum(["seed", "yahoo", "binance", "twelvedata", "manual"]).default("seed"),
  verified: z.boolean().default(false),
});

export const seedFileSchema = z.object({
  version: z.number().int().positive(),
  instruments: z.array(seedInstrumentSchema).min(1),
});

export type SeedInstrument = z.infer<typeof seedInstrumentSchema>;

export function parseSeedFile(rawJson: unknown): SeedInstrument[] {
  const parsed = seedFileSchema.parse(rawJson);
  const seen = new Set<string>();
  return parsed.instruments.map((item) => {
    const normalizedSymbol = item.symbol.toUpperCase();
    if (seen.has(normalizedSymbol)) {
      throw new Error(`Duplicate symbol in seed data: ${normalizedSymbol}`);
    }
    seen.add(normalizedSymbol);
    return {
      ...item,
      symbol: normalizedSymbol,
      quoteCcy: item.quoteCcy.toUpperCase(),
      baseCcy: item.baseCcy ? item.baseCcy.toUpperCase() : undefined,
    };
  });
}

export async function seedInstruments(
  db: AppDatabase,
  items: readonly SeedInstrument[]
): Promise<{ count: number }> {
  const now = new Date();

  for (const item of items) {
    await db
      .insert(instruments)
      .values({
        symbol: item.symbol,
        name: item.name,
        assetClass: item.assetClass,
        baseCcy: item.baseCcy ?? null,
        quoteCcy: item.quoteCcy,
        contractSize: String(item.contractSize),
        pipSize: String(item.pipSize),
        digits: item.digits,
        volumeMin: String(item.volumeMin),
        volumeStep: String(item.volumeStep),
        volumeMax: String(item.volumeMax),
        leverageCap: item.leverageCap ?? null,
        yahooSymbol: item.yahooSymbol ?? null,
        binanceSymbol: item.binanceSymbol ?? null,
        source: "seed",
        verified: item.verified,
        createdBy: null,
        deletedAt: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: instruments.symbol,
        targetWhere: sql`${instruments.createdBy} IS NULL AND ${instruments.deletedAt} IS NULL`,
        set: {
          name: item.name,
          assetClass: item.assetClass,
          baseCcy: item.baseCcy ?? null,
          quoteCcy: item.quoteCcy,
          contractSize: String(item.contractSize),
          pipSize: String(item.pipSize),
          digits: item.digits,
          volumeMin: String(item.volumeMin),
          volumeStep: String(item.volumeStep),
          volumeMax: String(item.volumeMax),
          leverageCap: item.leverageCap ?? null,
          yahooSymbol: item.yahooSymbol ?? null,
          binanceSymbol: item.binanceSymbol ?? null,
          source: "seed",
          verified: item.verified,
          updatedAt: now,
        },
      });
  }

  return { count: items.length };
}

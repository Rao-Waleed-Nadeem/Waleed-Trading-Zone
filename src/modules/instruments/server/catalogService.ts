import { createHash } from "node:crypto";
import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/core/db/client";
import { instruments } from "@/core/db/schema";
import type { AssetClass } from "@/modules/risk-calculator/engine";
import { InstrumentSearchIndex } from "../search";
import { BUNDLED_SEED_INSTRUMENTS, SEED_CATALOG_VERSION } from "../seed";
import type { CatalogInstrument, InstrumentCatalogResponse } from "../types";

type DbInstrumentRow = typeof instruments.$inferSelect;

export function mapDbInstrumentToCatalog(row: DbInstrumentRow): CatalogInstrument {
  return {
    id: row.id,
    symbol: row.symbol.toUpperCase(),
    name: row.name,
    assetClass: row.assetClass,
    ...(row.baseCcy ? { baseCcy: row.baseCcy.toUpperCase() } : {}),
    quoteCcy: row.quoteCcy.toUpperCase(),
    contractSize: Number(row.contractSize),
    pipSize: Number(row.pipSize),
    digits: row.digits,
    volumeMin: Number(row.volumeMin),
    volumeStep: Number(row.volumeStep),
    volumeMax: Number(row.volumeMax),
    ...(row.leverageCap !== null ? { leverageCap: row.leverageCap } : {}),
    ...(row.yahooSymbol ? { yahooSymbol: row.yahooSymbol } : {}),
    ...(row.binanceSymbol ? { binanceSymbol: row.binanceSymbol } : {}),
    source: row.source,
    verified: row.verified,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function computeCatalogEtag(items: readonly CatalogInstrument[]): string {
  const canonical = items.map((item) => ({
    s: item.symbol,
    n: item.name,
    c: item.assetClass,
    b: item.baseCcy ?? null,
    q: item.quoteCcy,
    cs: item.contractSize,
    ps: item.pipSize,
    d: item.digits,
    vmin: item.volumeMin,
    vstep: item.volumeStep,
    vmax: item.volumeMax,
    lc: item.leverageCap ?? null,
    y: item.yahooSymbol ?? null,
    bn: item.binanceSymbol ?? null,
    src: item.source,
    v: item.verified,
    u: item.updatedAt ?? null,
  }));

  const hash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex").slice(0, 16);
  return `"${hash}"`;
}

export function matchesIfNoneMatch(ifNoneMatchHeader: string | null, etag: string): boolean {
  if (!ifNoneMatchHeader) {
    return false;
  }

  const normalize = (value: string) => value.trim().replace(/^W\//i, "");
  const target = normalize(etag);

  return ifNoneMatchHeader
    .split(",")
    .map(normalize)
    .some((candidate) => candidate === "*" || candidate === target);
}

const seedIndex = new InstrumentSearchIndex(BUNDLED_SEED_INSTRUMENTS);

export async function queryCatalogInstruments(
  params: { query?: string; assetClass?: AssetClass; limit: number },
  dbArg?: AppDatabase | null
): Promise<CatalogInstrument[]> {
  const db = dbArg === undefined ? getDb() : dbArg;
  if (!db) {
    return seedIndex.search(params.query, {
      assetClass: params.assetClass,
      limit: params.limit,
    });
  }

  const conditions = [isNull(instruments.deletedAt), isNull(instruments.createdBy)];
  if (params.assetClass) {
    conditions.push(eq(instruments.assetClass, params.assetClass));
  }

  const trimmed = params.query?.trim() ?? "";
  if (!trimmed) {
    const rows = await db
      .select()
      .from(instruments)
      .where(and(...conditions))
      .orderBy(asc(instruments.symbol))
      .limit(params.limit);
    return rows.map(mapDbInstrumentToCatalog);
  }

  const lowerQ = trimmed.toLowerCase();
  const likePattern = `%${lowerQ}%`;
  const prefixPattern = `${lowerQ}%`;

  const searchFilter = or(
    sql`lower(${instruments.symbol}) LIKE ${likePattern}`,
    ilike(instruments.name, likePattern),
    sql`similarity(${instruments.name}, ${trimmed}) > 0.15`,
    sql`similarity(${instruments.symbol}, ${trimmed}) > 0.2`
  );

  const rows = await db
    .select()
    .from(instruments)
    .where(and(...conditions, searchFilter))
    .orderBy(
      sql`CASE
        WHEN lower(${instruments.symbol}) = ${lowerQ} THEN 0
        WHEN lower(${instruments.symbol}) LIKE ${prefixPattern} THEN 1
        WHEN lower(${instruments.symbol}) LIKE ${likePattern} THEN 2
        ELSE 3
      END ASC`,
      sql`GREATEST(similarity(${instruments.symbol}, ${trimmed}), similarity(${instruments.name}, ${trimmed})) DESC`,
      asc(instruments.symbol)
    )
    .limit(params.limit);

  return rows.map(mapDbInstrumentToCatalog);
}

export async function getFullCatalog(
  dbArg?: AppDatabase | null
): Promise<InstrumentCatalogResponse> {
  const db = dbArg === undefined ? getDb() : dbArg;

  let items: CatalogInstrument[];
  if (!db) {
    items = [...BUNDLED_SEED_INSTRUMENTS].sort((a, b) => a.symbol.localeCompare(b.symbol));
  } else {
    const rows = await db
      .select()
      .from(instruments)
      .where(and(isNull(instruments.deletedAt), isNull(instruments.createdBy)))
      .orderBy(asc(instruments.symbol));

    items =
      rows.length > 0
        ? rows.map(mapDbInstrumentToCatalog)
        : [...BUNDLED_SEED_INSTRUMENTS].sort((a, b) => a.symbol.localeCompare(b.symbol));
  }

  return {
    version: SEED_CATALOG_VERSION,
    etag: computeCatalogEtag(items),
    count: items.length,
    instruments: items,
  };
}

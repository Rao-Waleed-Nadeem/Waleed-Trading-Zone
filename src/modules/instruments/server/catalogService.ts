import { createHash } from "node:crypto";
import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/core/db/client";
import { instruments } from "@/core/db/schema";
import { InternalError, NotFoundError } from "@/core/http/errors";
import type { AssetClass } from "@/modules/risk-calculator/engine";
import { InstrumentSearchIndex } from "../search";
import { BUNDLED_SEED_INSTRUMENTS, SEED_CATALOG_VERSION } from "../seed";
import type { CreateInstrumentBody, UpdateInstrumentBody } from "../schemas";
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
  params: {
    query?: string;
    assetClass?: AssetClass;
    limit: number;
    userId?: string | null;
    scope?: "all" | "mine";
  },
  dbArg?: AppDatabase | null
): Promise<CatalogInstrument[]> {
  const db = dbArg === undefined ? getDb() : dbArg;
  if (!db) {
    if (params.scope === "mine") {
      return [];
    }
    return seedIndex.search(params.query, {
      assetClass: params.assetClass,
      limit: params.limit,
    });
  }

  const scopeFilter =
    params.scope === "mine" && params.userId
      ? eq(instruments.createdBy, params.userId)
      : params.userId
        ? or(isNull(instruments.createdBy), eq(instruments.createdBy, params.userId))
        : isNull(instruments.createdBy);

  const conditions = [isNull(instruments.deletedAt), scopeFilter];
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
    return deduplicateUserOverGlobal(rows.map(mapDbInstrumentToCatalog), rows);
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

  return deduplicateUserOverGlobal(rows.map(mapDbInstrumentToCatalog), rows);
}

function deduplicateUserOverGlobal(
  mapped: readonly CatalogInstrument[],
  rows: readonly DbInstrumentRow[]
): CatalogInstrument[] {
  const bySymbol = new Map<string, { item: CatalogInstrument; isUserOwned: boolean }>();
  mapped.forEach((item, idx) => {
    const isUserOwned = rows[idx]?.createdBy !== null;
    const existing = bySymbol.get(item.symbol);
    if (!existing || (isUserOwned && !existing.isUserOwned)) {
      bySymbol.set(item.symbol, { item, isUserOwned });
    }
  });
  return Array.from(bySymbol.values()).map((entry) => entry.item);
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

function requireInstrumentsDb(dbArg?: AppDatabase | null): AppDatabase {
  const db = dbArg === undefined ? getDb() : dbArg;
  if (!db) {
    throw new InternalError("Database is not configured");
  }
  return db;
}

export async function createUserInstrument(
  userId: string,
  input: CreateInstrumentBody,
  dbArg?: AppDatabase | null
): Promise<CatalogInstrument> {
  const db = requireInstrumentsDb(dbArg);
  const upperSymbol = input.symbol.trim().toUpperCase();
  const now = new Date();

  const [existing] = await db
    .select()
    .from(instruments)
    .where(
      and(
        eq(instruments.createdBy, userId),
        sql`lower(${instruments.symbol}) = ${upperSymbol.toLowerCase()}`,
        isNull(instruments.deletedAt)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(instruments)
      .set({
        name: input.name.trim(),
        assetClass: input.assetClass,
        baseCcy: input.baseCcy ? input.baseCcy.trim().toUpperCase() : null,
        quoteCcy: input.quoteCcy.trim().toUpperCase(),
        contractSize: input.contractSize.toString(),
        pipSize: input.pipSize.toString(),
        digits: input.digits,
        volumeMin: input.volumeMin.toString(),
        volumeStep: input.volumeStep.toString(),
        volumeMax: input.volumeMax.toString(),
        leverageCap: input.leverageCap ?? null,
        yahooSymbol: input.yahooSymbol ?? null,
        binanceSymbol: input.binanceSymbol ?? null,
        source: input.source,
        verified: input.verified,
        updatedAt: now,
      })
      .where(eq(instruments.id, existing.id))
      .returning();

    return mapDbInstrumentToCatalog(updated!);
  }

  const [inserted] = await db
    .insert(instruments)
    .values({
      symbol: upperSymbol,
      name: input.name.trim(),
      assetClass: input.assetClass,
      baseCcy: input.baseCcy ? input.baseCcy.trim().toUpperCase() : null,
      quoteCcy: input.quoteCcy.trim().toUpperCase(),
      contractSize: input.contractSize.toString(),
      pipSize: input.pipSize.toString(),
      digits: input.digits,
      volumeMin: input.volumeMin.toString(),
      volumeStep: input.volumeStep.toString(),
      volumeMax: input.volumeMax.toString(),
      leverageCap: input.leverageCap ?? null,
      yahooSymbol: input.yahooSymbol ?? null,
      binanceSymbol: input.binanceSymbol ?? null,
      source: input.source,
      verified: input.verified,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return mapDbInstrumentToCatalog(inserted!);
}

export async function updateUserInstrument(
  userId: string,
  instrumentId: string,
  patch: UpdateInstrumentBody,
  dbArg?: AppDatabase | null
): Promise<CatalogInstrument> {
  const db = requireInstrumentsDb(dbArg);
  const [existing] = await db
    .select()
    .from(instruments)
    .where(and(eq(instruments.id, instrumentId), isNull(instruments.deletedAt)))
    .limit(1);

  if (!existing || (existing.createdBy !== null && existing.createdBy !== userId)) {
    throw new NotFoundError("Instrument not found");
  }

  const now = new Date();
  // Editing a global seed instrument clones/updates a user-scoped row instead of mutating shared seed rows.
  if (existing.createdBy === null) {
    return createUserInstrument(
      userId,
      {
        symbol: existing.symbol,
        name: patch.name ?? existing.name,
        assetClass: patch.assetClass ?? existing.assetClass,
        baseCcy:
          patch.baseCcy === undefined
            ? (existing.baseCcy ?? undefined)
            : (patch.baseCcy ?? undefined),
        quoteCcy: patch.quoteCcy ?? existing.quoteCcy,
        contractSize: patch.contractSize ?? Number(existing.contractSize),
        pipSize: patch.pipSize ?? Number(existing.pipSize),
        digits: patch.digits ?? existing.digits,
        volumeMin: patch.volumeMin ?? Number(existing.volumeMin),
        volumeStep: patch.volumeStep ?? Number(existing.volumeStep),
        volumeMax: patch.volumeMax ?? Number(existing.volumeMax),
        leverageCap: patch.leverageCap === undefined ? existing.leverageCap : patch.leverageCap,
        yahooSymbol: patch.yahooSymbol === undefined ? existing.yahooSymbol : patch.yahooSymbol,
        binanceSymbol:
          patch.binanceSymbol === undefined ? existing.binanceSymbol : patch.binanceSymbol,
        source: existing.source,
        verified: patch.verified ?? existing.verified,
      },
      db
    );
  }

  const [updated] = await db
    .update(instruments)
    .set({
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.assetClass !== undefined ? { assetClass: patch.assetClass } : {}),
      ...(patch.baseCcy !== undefined
        ? { baseCcy: patch.baseCcy ? patch.baseCcy.trim().toUpperCase() : null }
        : {}),
      ...(patch.quoteCcy !== undefined ? { quoteCcy: patch.quoteCcy.trim().toUpperCase() } : {}),
      ...(patch.contractSize !== undefined ? { contractSize: patch.contractSize.toString() } : {}),
      ...(patch.pipSize !== undefined ? { pipSize: patch.pipSize.toString() } : {}),
      ...(patch.digits !== undefined ? { digits: patch.digits } : {}),
      ...(patch.volumeMin !== undefined ? { volumeMin: patch.volumeMin.toString() } : {}),
      ...(patch.volumeStep !== undefined ? { volumeStep: patch.volumeStep.toString() } : {}),
      ...(patch.volumeMax !== undefined ? { volumeMax: patch.volumeMax.toString() } : {}),
      ...(patch.leverageCap !== undefined ? { leverageCap: patch.leverageCap } : {}),
      ...(patch.yahooSymbol !== undefined ? { yahooSymbol: patch.yahooSymbol } : {}),
      ...(patch.binanceSymbol !== undefined ? { binanceSymbol: patch.binanceSymbol } : {}),
      ...(patch.verified !== undefined ? { verified: patch.verified } : {}),
      updatedAt: now,
    })
    .where(and(eq(instruments.id, instrumentId), eq(instruments.createdBy, userId)))
    .returning();

  return mapDbInstrumentToCatalog(updated!);
}

export async function softDeleteUserInstrument(
  userId: string,
  instrumentId: string,
  dbArg?: AppDatabase | null
): Promise<{ deletedId: string }> {
  const db = requireInstrumentsDb(dbArg);
  const [existing] = await db
    .select({ id: instruments.id })
    .from(instruments)
    .where(
      and(
        eq(instruments.id, instrumentId),
        eq(instruments.createdBy, userId),
        isNull(instruments.deletedAt)
      )
    )
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Instrument not found");
  }

  const now = new Date();
  await db
    .update(instruments)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(instruments.id, instrumentId));

  return { deletedId: instrumentId };
}

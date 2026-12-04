import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { type AppDatabase, getDb } from "@/core/db/client";
import { brokerProfiles, instrumentOverrides, instruments } from "@/core/db/schema/instruments";
import { ForbiddenError, InternalError, NotFoundError } from "@/core/http/errors";
import { BUNDLED_SEED_INSTRUMENTS } from "@/modules/instruments/seed";
import type {
  CreateBrokerProfileBody,
  UpdateBrokerProfileBody,
  UpsertInstrumentOverrideBody,
} from "../schemas";
import {
  type BrokerProfile,
  DEFAULT_BROKER_PROFILE_ID,
  DEFAULT_BROKER_PROFILE_NAME,
  DEFAULT_BROKER_PROFILE_NOTES,
  type InstrumentSpecOverride,
} from "../types";

type BrokerProfileRow = typeof brokerProfiles.$inferSelect;
type InstrumentOverrideRow = typeof instrumentOverrides.$inferSelect;
type InstrumentRow = typeof instruments.$inferSelect;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireDb(dbArg?: AppDatabase | null): AppDatabase {
  const db = dbArg === undefined ? getDb() : dbArg;
  if (!db) {
    throw new InternalError("Database is not configured");
  }
  return db;
}

export function mapBrokerProfileRow(row: BrokerProfileRow): BrokerProfile {
  return {
    id: row.id,
    name: row.name,
    notes: row.notes ?? null,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapInstrumentOverrideRow(
  row: InstrumentOverrideRow,
  symbol: string
): InstrumentSpecOverride {
  return {
    id: row.id,
    brokerProfileId: row.brokerProfileId,
    instrumentId: row.instrumentId,
    symbol: symbol.toUpperCase(),
    contractSize: row.contractSize !== null ? Number(row.contractSize) : null,
    pipSize: row.pipSize !== null ? Number(row.pipSize) : null,
    digits: row.digits ?? null,
    volumeMin: row.volumeMin !== null ? Number(row.volumeMin) : null,
    volumeStep: row.volumeStep !== null ? Number(row.volumeStep) : null,
    volumeMax: row.volumeMax !== null ? Number(row.volumeMax) : null,
    leverageCap: row.leverageCap ?? null,
    symbolAlias: row.symbolAlias ?? null,
    verified: row.verified,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertProfileOwnership(
  db: AppDatabase,
  userId: string,
  profileId: string
): Promise<BrokerProfileRow> {
  const [profile] = await db
    .select()
    .from(brokerProfiles)
    .where(eq(brokerProfiles.id, profileId))
    .limit(1);

  if (!profile) {
    throw new NotFoundError(`Broker profile ${profileId} not found`);
  }
  if (profile.userId !== userId) {
    throw new ForbiddenError("You do not have permission to modify this broker profile");
  }
  return profile;
}

function normalizeSymbolKey(targetIdOrSymbol: string, fallbackSymbol?: string): string | null {
  const trimmed = targetIdOrSymbol.trim();
  if (!trimmed) return fallbackSymbol?.trim().toUpperCase() ?? null;
  if (trimmed.toLowerCase().startsWith("seed:")) {
    return trimmed.slice(5).trim().toUpperCase() || null;
  }
  if (!UUID_REGEX.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return fallbackSymbol?.trim().toUpperCase() ?? null;
}

async function resolveInstrumentRowForOverride(
  db: AppDatabase,
  userId: string,
  targetIdOrSymbol: string,
  fallbackSymbol?: string
): Promise<InstrumentRow> {
  if (UUID_REGEX.test(targetIdOrSymbol.trim())) {
    const [byId] = await db
      .select()
      .from(instruments)
      .where(
        and(
          eq(instruments.id, targetIdOrSymbol.trim()),
          isNull(instruments.deletedAt),
          or(isNull(instruments.createdBy), eq(instruments.createdBy, userId))
        )
      )
      .limit(1);
    if (byId) {
      return byId;
    }
  }

  const symbol = normalizeSymbolKey(targetIdOrSymbol, fallbackSymbol);
  if (!symbol) {
    throw new NotFoundError(`Instrument ${targetIdOrSymbol} not found`);
  }

  const [bySymbol] = await db
    .select()
    .from(instruments)
    .where(
      and(
        sql`upper(${instruments.symbol}) = ${symbol}`,
        isNull(instruments.deletedAt),
        or(isNull(instruments.createdBy), eq(instruments.createdBy, userId))
      )
    )
    .orderBy(desc(instruments.createdBy))
    .limit(1);

  if (bySymbol) {
    return bySymbol;
  }

  const seedMatch = BUNDLED_SEED_INSTRUMENTS.find((item) => item.symbol.toUpperCase() === symbol);
  if (!seedMatch) {
    throw new NotFoundError(`Instrument ${targetIdOrSymbol} not found`);
  }

  const [inserted] = await db
    .insert(instruments)
    .values({
      symbol: seedMatch.symbol.toUpperCase(),
      name: seedMatch.name,
      assetClass: seedMatch.assetClass,
      baseCcy: seedMatch.baseCcy ?? null,
      quoteCcy: seedMatch.quoteCcy.toUpperCase(),
      contractSize: String(seedMatch.contractSize),
      pipSize: String(seedMatch.pipSize),
      digits: seedMatch.digits,
      volumeMin: String(seedMatch.volumeMin),
      volumeStep: String(seedMatch.volumeStep),
      volumeMax: String(seedMatch.volumeMax),
      leverageCap: seedMatch.leverageCap ?? null,
      yahooSymbol: seedMatch.yahooSymbol ?? null,
      binanceSymbol: seedMatch.binanceSymbol ?? null,
      source: seedMatch.source,
      verified: seedMatch.verified,
      createdBy: null,
    })
    .returning();

  if (!inserted) {
    throw new InternalError(`Failed to provision seed instrument ${symbol}`);
  }

  return inserted;
}

export async function listBrokerProfilesForUser(
  userId: string,
  dbArg?: AppDatabase | null
): Promise<{ profiles: BrokerProfile[]; overrides: InstrumentSpecOverride[] }> {
  const db = requireDb(dbArg);

  let profileRows = await db
    .select()
    .from(brokerProfiles)
    .where(eq(brokerProfiles.userId, userId))
    .orderBy(desc(brokerProfiles.isDefault), asc(brokerProfiles.createdAt));

  if (profileRows.length === 0) {
    const [createdDefault] = await db
      .insert(brokerProfiles)
      .values({
        userId,
        name: DEFAULT_BROKER_PROFILE_NAME,
        notes: DEFAULT_BROKER_PROFILE_NOTES,
        isDefault: true,
      })
      .returning();

    if (createdDefault) {
      profileRows = [createdDefault];
    }
  }

  const profiles = profileRows.map(mapBrokerProfileRow);
  if (profiles.length === 0) {
    return { profiles: [], overrides: [] };
  }

  const profileIds = profiles.map((p) => p.id);
  const overrideRows = await db
    .select({
      override: instrumentOverrides,
      symbol: instruments.symbol,
    })
    .from(instrumentOverrides)
    .innerJoin(instruments, eq(instrumentOverrides.instrumentId, instruments.id))
    .where(inArray(instrumentOverrides.brokerProfileId, profileIds))
    .orderBy(asc(instruments.symbol));

  return {
    profiles,
    overrides: overrideRows.map((entry) => mapInstrumentOverrideRow(entry.override, entry.symbol)),
  };
}

export async function createBrokerProfileForUser(
  userId: string,
  input: CreateBrokerProfileBody,
  dbArg?: AppDatabase | null
): Promise<{ profile: BrokerProfile }> {
  const db = requireDb(dbArg);

  const existing = await db.select().from(brokerProfiles).where(eq(brokerProfiles.userId, userId));

  const shouldBeDefault = input.isDefault ?? existing.length === 0;
  if (shouldBeDefault && existing.length > 0) {
    await db
      .update(brokerProfiles)
      .set({ isDefault: false, updatedAt: new Date() })
      .where(and(eq(brokerProfiles.userId, userId), eq(brokerProfiles.isDefault, true)));
  }

  const clientId = input.id && input.id !== DEFAULT_BROKER_PROFILE_ID ? input.id : undefined;

  const [created] = await db
    .insert(brokerProfiles)
    .values({
      ...(clientId ? { id: clientId } : {}),
      userId,
      name: input.name.trim(),
      notes: input.notes ?? null,
      isDefault: shouldBeDefault,
    })
    .returning();

  if (!created) {
    throw new InternalError("Failed to create broker profile");
  }

  return { profile: mapBrokerProfileRow(created) };
}

export async function updateBrokerProfileForUser(
  userId: string,
  profileId: string,
  input: UpdateBrokerProfileBody,
  dbArg?: AppDatabase | null
): Promise<{ profile: BrokerProfile }> {
  const db = requireDb(dbArg);
  await assertProfileOwnership(db, userId, profileId);

  if (input.isDefault === true) {
    await db
      .update(brokerProfiles)
      .set({ isDefault: false, updatedAt: new Date() })
      .where(and(eq(brokerProfiles.userId, userId), eq(brokerProfiles.isDefault, true)));
  }

  const updateValues: Partial<typeof brokerProfiles.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) {
    updateValues.name = input.name.trim();
  }
  if (input.notes !== undefined) {
    updateValues.notes = input.notes;
  }
  if (input.isDefault !== undefined) {
    updateValues.isDefault = input.isDefault;
  }

  const [updated] = await db
    .update(brokerProfiles)
    .set(updateValues)
    .where(and(eq(brokerProfiles.id, profileId), eq(brokerProfiles.userId, userId)))
    .returning();

  if (!updated) {
    throw new InternalError("Failed to update broker profile");
  }

  return { profile: mapBrokerProfileRow(updated) };
}

export async function upsertInstrumentOverrideForUser(
  userId: string,
  targetInstrumentIdOrSymbol: string,
  profileId: string,
  body: UpsertInstrumentOverrideBody,
  dbArg?: AppDatabase | null
): Promise<{ override: InstrumentSpecOverride }> {
  const db = requireDb(dbArg);
  await assertProfileOwnership(db, userId, profileId);
  const instrument = await resolveInstrumentRowForOverride(
    db,
    userId,
    targetInstrumentIdOrSymbol,
    body.symbol
  );

  const [existing] = await db
    .select()
    .from(instrumentOverrides)
    .where(
      and(
        eq(instrumentOverrides.brokerProfileId, profileId),
        eq(instrumentOverrides.instrumentId, instrument.id)
      )
    )
    .limit(1);

  const now = new Date();
  const nextVerified = body.verified ?? existing?.verified ?? false;
  const nextVerifiedAt =
    body.verified !== undefined ? (body.verified ? now : null) : (existing?.verifiedAt ?? null);

  if (existing) {
    const [updated] = await db
      .update(instrumentOverrides)
      .set({
        ...(body.contractSize !== undefined
          ? { contractSize: body.contractSize !== null ? String(body.contractSize) : null }
          : {}),
        ...(body.pipSize !== undefined
          ? { pipSize: body.pipSize !== null ? String(body.pipSize) : null }
          : {}),
        ...(body.digits !== undefined ? { digits: body.digits } : {}),
        ...(body.volumeMin !== undefined
          ? { volumeMin: body.volumeMin !== null ? String(body.volumeMin) : null }
          : {}),
        ...(body.volumeStep !== undefined
          ? { volumeStep: body.volumeStep !== null ? String(body.volumeStep) : null }
          : {}),
        ...(body.volumeMax !== undefined
          ? { volumeMax: body.volumeMax !== null ? String(body.volumeMax) : null }
          : {}),
        ...(body.leverageCap !== undefined ? { leverageCap: body.leverageCap } : {}),
        ...(body.symbolAlias !== undefined ? { symbolAlias: body.symbolAlias || null } : {}),
        verified: nextVerified,
        verifiedAt: nextVerifiedAt,
        updatedAt: now,
      })
      .where(eq(instrumentOverrides.id, existing.id))
      .returning();

    if (!updated) {
      throw new InternalError("Failed to update instrument override");
    }

    return { override: mapInstrumentOverrideRow(updated, instrument.symbol) };
  }

  const [created] = await db
    .insert(instrumentOverrides)
    .values({
      ...(body.id ? { id: body.id } : {}),
      brokerProfileId: profileId,
      instrumentId: instrument.id,
      contractSize:
        body.contractSize !== undefined && body.contractSize !== null
          ? String(body.contractSize)
          : null,
      pipSize: body.pipSize !== undefined && body.pipSize !== null ? String(body.pipSize) : null,
      digits: body.digits ?? null,
      volumeMin:
        body.volumeMin !== undefined && body.volumeMin !== null ? String(body.volumeMin) : null,
      volumeStep:
        body.volumeStep !== undefined && body.volumeStep !== null ? String(body.volumeStep) : null,
      volumeMax:
        body.volumeMax !== undefined && body.volumeMax !== null ? String(body.volumeMax) : null,
      leverageCap: body.leverageCap ?? null,
      symbolAlias: body.symbolAlias || null,
      verified: nextVerified,
      verifiedAt: nextVerifiedAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!created) {
    throw new InternalError("Failed to create instrument override");
  }

  return { override: mapInstrumentOverrideRow(created, instrument.symbol) };
}

export async function deleteInstrumentOverrideForUser(
  userId: string,
  targetInstrumentIdOrSymbol: string,
  profileId: string,
  dbArg?: AppDatabase | null
): Promise<{ deleted: true; symbol: string }> {
  const db = requireDb(dbArg);
  await assertProfileOwnership(db, userId, profileId);
  const instrument = await resolveInstrumentRowForOverride(db, userId, targetInstrumentIdOrSymbol);

  await db
    .delete(instrumentOverrides)
    .where(
      and(
        eq(instrumentOverrides.brokerProfileId, profileId),
        eq(instrumentOverrides.instrumentId, instrument.id)
      )
    );

  return { deleted: true, symbol: instrument.symbol.toUpperCase() };
}

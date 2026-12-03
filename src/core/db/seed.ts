import { readFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { createDb } from "./client";
import { parseSeedFile, seedInstruments } from "./seedInstruments";

config({ path: ".env.local" });
config();

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set. Add it to .env.local or your environment.");
  }

  const seedPath = path.resolve(process.cwd(), "data/instruments.seed.json");
  const rawJson = JSON.parse(readFileSync(seedPath, "utf8")) as unknown;
  const items = parseSeedFile(rawJson);

  const db = createDb(databaseUrl);
  const { count } = await seedInstruments(db, items);
  console.log(`Seeded ${count} instruments from data/instruments.seed.json (idempotent upsert).`);
}

main().catch((error: unknown) => {
  console.error("Failed to seed database:", error);
  process.exit(1);
});

import Fuse from "fuse.js";
import type { AssetClass } from "@/modules/risk-calculator/engine";
import type { CatalogInstrument } from "./types";

export interface SearchOptions {
  assetClass?: AssetClass;
  limit?: number;
}

const DEFAULT_SEARCH_LIMIT = 20;

export class InstrumentSearchIndex {
  private readonly items: readonly CatalogInstrument[];
  private readonly fuse: Fuse<CatalogInstrument>;

  constructor(instruments: readonly CatalogInstrument[]) {
    this.items = [...instruments].sort((a, b) => a.symbol.localeCompare(b.symbol));
    this.fuse = new Fuse(this.items, {
      keys: [
        { name: "symbol", weight: 0.65 },
        { name: "name", weight: 0.3 },
        { name: "assetClass", weight: 0.05 },
      ],
      threshold: 0.35,
      ignoreLocation: true,
      includeScore: true,
      minMatchCharLength: 1,
    });
  }

  search(query?: string, options: SearchOptions = {}): CatalogInstrument[] {
    const limit = options.limit ?? DEFAULT_SEARCH_LIMIT;
    const trimmed = query?.trim() ?? "";
    const assetClass = options.assetClass;

    if (!trimmed) {
      const filtered = assetClass
        ? this.items.filter((item) => item.assetClass === assetClass)
        : this.items;
      return filtered.slice(0, limit);
    }

    const qUpper = trimmed.toUpperCase();
    const seen = new Set<string>();
    const exactMatches: CatalogInstrument[] = [];
    const prefixMatches: CatalogInstrument[] = [];

    for (const item of this.items) {
      if (assetClass && item.assetClass !== assetClass) {
        continue;
      }
      if (item.symbol === qUpper) {
        exactMatches.push(item);
        seen.add(item.symbol);
      } else if (item.symbol.startsWith(qUpper)) {
        prefixMatches.push(item);
        seen.add(item.symbol);
      }
    }

    const combined = [...exactMatches, ...prefixMatches];
    if (combined.length >= limit) {
      return combined.slice(0, limit);
    }

    const fuzzyHits = this.fuse.search(trimmed);
    for (const hit of fuzzyHits) {
      const item = hit.item;
      if (assetClass && item.assetClass !== assetClass) {
        continue;
      }
      if (!seen.has(item.symbol)) {
        combined.push(item);
        seen.add(item.symbol);
        if (combined.length >= limit) {
          break;
        }
      }
    }

    return combined;
  }

  get all(): readonly CatalogInstrument[] {
    return this.items;
  }
}

export function searchInstruments(
  instruments: readonly CatalogInstrument[],
  query?: string,
  options?: SearchOptions
): CatalogInstrument[] {
  return new InstrumentSearchIndex(instruments).search(query, options);
}

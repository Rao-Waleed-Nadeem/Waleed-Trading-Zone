import type { ModuleDescriptor } from "@/modules/types";
import {
  createTradeBodySchema,
  listTradesQuerySchema,
  tradeSingleResponseSchema,
  tradeUpdateResponseSchema,
  tradesListResponseSchema,
  updateTradeBodySchema,
} from "./schemas";

export { computeTradePnl, computeTradePnlFromSnapshot } from "./pnl";
export {
  createTradeBodySchema,
  listTradesQuerySchema,
  tradeCalcSnapshotSchema,
  tradeDirectionSchema,
  tradeIdParamSchema,
  tradeRecordSchema,
  tradeSingleResponseSchema,
  tradeStatusSchema,
  tradeUpdateResponseSchema,
  tradesListResponseSchema,
  updateTradeBodySchema,
} from "./schemas";
export type { CreateTradeBody, UpdateTradeBody } from "./schemas";
export type { TradeCalcSnapshot, TradeRecord, TradeStatus } from "./types";

export const journalModule: ModuleDescriptor = {
  id: "journal",
  name: "Trade Journal",
  version: "1.0.0",
  enabled: true,
  routes: [
    {
      method: "GET",
      path: "/trades",
      summary: "List planned, open, closed, and cancelled trades",
      tags: ["Journal"],
      auth: "user",
      querySchema: listTradesQuerySchema,
      responseSchema: tradesListResponseSchema,
    },
    {
      method: "POST",
      path: "/trades",
      summary: "Save a planned trade snapshot from the risk calculator",
      tags: ["Journal"],
      auth: "user",
      bodySchema: createTradeBodySchema,
      responseSchema: tradeSingleResponseSchema,
    },
    {
      method: "PATCH",
      path: "/trades/{id}",
      summary:
        "Mark a trade open/cancelled or close with exit price (computes P&L and logs balance event)",
      tags: ["Journal"],
      auth: "user",
      bodySchema: updateTradeBodySchema,
      responseSchema: tradeUpdateResponseSchema,
    },
  ],
  navItems: [
    {
      id: "journal",
      label: "Journal",
      href: "/journal",
      order: 4,
    },
  ],
};

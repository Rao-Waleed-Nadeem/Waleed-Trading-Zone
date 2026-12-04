import { afterEach, describe, expect, it, vi } from "vitest";
import { type AppEventMap, appEventBus, TypedEventBus } from "./bus";

describe("TypedEventBus", () => {
  afterEach(() => {
    appEventBus.clear();
    vi.restoreAllMocks();
  });

  it("delivers typed events synchronously to active subscribers and supports unsubscribe", () => {
    const bus = new TypedEventBus<AppEventMap>();
    const received: Array<{ symbol: string; lots: number }> = [];

    const off = bus.on("trade.planned", (payload) => {
      received.push({ symbol: payload.symbol, lots: payload.lots });
    });

    bus.emit("trade.planned", {
      tradeId: "t-1",
      userId: "u-1",
      tradingAccountId: "a-1",
      symbol: "EURUSD",
      direction: "LONG",
      lots: 0.02,
    });
    expect(received).toEqual([{ symbol: "EURUSD", lots: 0.02 }]);

    off();
    expect(bus.listenerCount("trade.planned")).toBe(0);

    bus.emit("trade.planned", {
      tradeId: "t-2",
      userId: "u-1",
      tradingAccountId: "a-1",
      symbol: "XAUUSD",
      direction: "SHORT",
      lots: 0.1,
    });
    expect(received).toHaveLength(1);
  });

  it("supports once() listeners and isolates subscriber errors", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const bus = new TypedEventBus<AppEventMap>();
    let calls = 0;

    bus.on("profile.switched", () => {
      throw new Error("boom");
    });
    bus.once("profile.switched", () => {
      calls += 1;
    });

    bus.emit("profile.switched", { brokerProfileId: "p-1", name: "VebsonFX" });
    bus.emit("profile.switched", { brokerProfileId: "p-2", name: "Cent" });

    expect(calls).toBe(1);
    expect(errSpy).toHaveBeenCalledTimes(2);
  });
});

import { logger } from "@/core/logging/logger";

export interface AppEventMap {
  "trade.planned": {
    tradeId: string;
    userId: string;
    tradingAccountId: string;
    symbol: string;
    direction: "LONG" | "SHORT";
    lots: number;
  };
  "trade.opened": {
    tradeId: string;
    userId: string;
  };
  "trade.closed": {
    tradeId: string;
    userId: string;
    tradingAccountId: string;
    pnl: number;
  };
  "account.balanceChanged": {
    tradingAccountId: string;
    delta: number;
    balanceAfter: number;
    reason: "deposit" | "withdrawal" | "trade" | "adjustment";
  };
  "instrument.verified": {
    symbol: string;
    brokerProfileId: string;
    verified: boolean;
  };
  "profile.switched": {
    brokerProfileId: string;
    name: string;
  };
}

export type EventHandler<TPayload> = (payload: TPayload) => void | Promise<void>;

export class TypedEventBus<TEvents extends object> {
  private readonly listeners = new Map<keyof TEvents, Set<EventHandler<never>>>();

  on<K extends keyof TEvents>(event: K, handler: EventHandler<TEvents[K]>): () => void {
    let bucket = this.listeners.get(event);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(event, bucket);
    }
    bucket.add(handler as EventHandler<never>);
    return () => this.off(event, handler);
  }

  once<K extends keyof TEvents>(event: K, handler: EventHandler<TEvents[K]>): () => void {
    const wrapped: EventHandler<TEvents[K]> = (payload) => {
      this.off(event, wrapped);
      return handler(payload);
    };
    return this.on(event, wrapped);
  }

  off<K extends keyof TEvents>(event: K, handler: EventHandler<TEvents[K]>): void {
    const bucket = this.listeners.get(event);
    if (!bucket) return;
    bucket.delete(handler as EventHandler<never>);
    if (bucket.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
    const bucket = this.listeners.get(event);
    if (!bucket || bucket.size === 0) {
      return;
    }

    for (const handler of [...bucket]) {
      try {
        const maybePromise = (handler as EventHandler<TEvents[K]>)(payload);
        if (
          maybePromise !== null &&
          typeof maybePromise === "object" &&
          "catch" in maybePromise &&
          typeof maybePromise.catch === "function"
        ) {
          maybePromise.catch((err: unknown) => {
            logger.error({
              event: "event_bus.async_subscriber_error",
              message: err instanceof Error ? err.message : String(err),
              meta: { eventName: String(event) },
            });
          });
        }
      } catch (err) {
        logger.error({
          event: "event_bus.subscriber_error",
          message: err instanceof Error ? err.message : String(err),
          meta: { eventName: String(event) },
        });
      }
    }
  }

  listenerCount<K extends keyof TEvents>(event: K): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  clear(): void {
    this.listeners.clear();
  }
}

export const appEventBus = new TypedEventBus<AppEventMap>();

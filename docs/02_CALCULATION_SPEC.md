# 02 — Calculation Spec (source of truth for the engine)

## Types
```ts
type Instrument = {
  symbol: string;            // "EURUSD"
  name: string;
  assetClass: "forex"|"metal"|"index"|"energy"|"crypto"|"stock"|"etf"|"commodity";
  baseCcy?: string;          // "EUR" (forex/crypto/metal base)
  quoteCcy: string;          // "USD"  ← currency in which P&L is denominated
  contractSize: number;      // units per 1.00 lot (forex 100000, XAUUSD 100, BTCUSD 1)
  pipSize: number;           // price distance of 1 pip (0.0001, JPY 0.01, XAU 0.1 or 0.01 per broker)
  digits: number;            // price decimals
  volumeMin: number; volumeStep: number; volumeMax: number;   // lots
  leverageCap?: number;      // per-instrument leverage override
  yahooSymbol?: string; binanceSymbol?: string;
  verified: boolean;         // owner-confirmed against broker
};
type RiskInput = {
  accountCcy: string; balance: number; leverage: number;
  riskMode: "percent"|"amount"; riskValue: number;
  entry: number; sl: number; tp: number;
  instrument: Instrument;
  fx: (from: string, to: string) => number | null;   // sync lookup from cache; returns multiplier
};
```

## Algorithm
1. **Validate** (all numbers finite, > 0; balance > 0; risk > 0; riskPercent ≤ 100; riskAmount ≤ balance warn if > balance).
2. **Direction**: `sl < entry && tp > entry` → LONG; `sl > entry && tp < entry` → SHORT; else error `INVALID_LEVELS` (message explains the required ordering).
3. `slDist = |entry − sl|`, `tpDist = |tp − entry|`, `rr = tpDist / slDist`.
4. `riskAmount = riskMode==="percent" ? balance * riskValue/100 : riskValue`.
5. `conv = fx(quoteCcy, accountCcy)` (1 if same). If `null` → error `FX_UNAVAILABLE` naming the missing pair (UI offers manual rate input).
6. `lossPerLot = slDist * contractSize * conv` (account currency).
7. `rawLots = riskAmount / lossPerLot`.
8. `lots = floor(rawLots / volumeStep) * volumeStep` (decimal-safe), clamp to `volumeMax`.
   - If `lots < volumeMin`: set `lots = 0`, flag `BELOW_MIN_LOT` with `minLotRisk = volumeMin*lossPerLot` and `minLotRiskPercent` so the user sees what the smallest trade would risk.
9. `actualRisk = lots * lossPerLot`; `actualRiskPct = actualRisk / balance * 100`.
10. `potentialProfit = lots * tpDist * contractSize * conv`.
11. `slPips = slDist / pipSize`, `tpPips = tpDist / pipSize` (label "points" for index/crypto if pipSize==tickSize convention).
12. `margin = lots * contractSize * entry * conv / effectiveLeverage` where `effectiveLeverage = min(account.leverage, instrument.leverageCap ?? ∞)`.
    Warn `MARGIN_EXCEEDS_BALANCE` if margin > balance; warn `LOW_FREE_MARGIN` if margin > 50% of balance.
13. Extra outputs: `pipValuePerLot = pipSize * contractSize * conv`, `breakevenWinRate = 1/(1+rr)`, `loss/profit` at SL/TP.
14. Warnings: `HIGH_RISK` if riskPercent > 2 (soft, configurable), `RR_BELOW_1` if rr < 1, `STALE_FX` if fx age > 10 min.

## FX conversion `fx(from,to)`
Maintain a rates table relative to USD from Frankfurter (`/latest?base=USD`). `fx(a,b) = rate(USD→b) / rate(USD→a)` with rate(USD→USD)=1. Pure lookup, no network on the hot path.
Crypto quote currencies (USDT) treated as USD parity (note in UI).

## Golden test cases (must pass; add more)
| # | Instrument | Account | Risk | Entry | SL | TP | Expected |
|---|---|---|---|---|---|---|---|
| 1 | EURUSD (cs 100000, step .01, min .01) | USD 1000 | 1% (=10) | 1.1000 | 1.0950 | 1.1100 | LONG, slPips 50, lossPerLot 500, **lots 0.02**, profit 20, rr 2 |
| 2 | XAUUSD (cs 100, pip .1) | USD 10000 | $100 | 2000.00 | 1990.00 | 2030.00 | LONG, lossPerLot 1000, **lots 0.10**, profit 300, rr 3 |
| 3 | USDJPY (cs 100000, quote JPY, USDJPY rate 150 → fx(JPY,USD)=1/150) | USD 1000 | $10 | 150.00 | 149.50 | 151.00 | LONG, lossPerLot 333.33, **lots 0.03** |
| 4 | BTCUSD (cs 1, step .01) | USD 5000 | $50 | 100000 | 101000 | 98000 | SHORT, lossPerLot 1000, **lots 0.05**, profit 100 |
| 5 | EURUSD | USD 100 | 0.1% (=0.10) | 1.1000 | 1.0950 | 1.1100 | rawLots 0.0002 → lots 0, `BELOW_MIN_LOT`, minLotRisk 5 |
| 6 | EURUSD | EUR 1000 (fx(USD,EUR)=0.9) | 1% (=10) | 1.1000 | 1.0950 | 1.1100 | lossPerLot 450 EUR, lots 0.02 |
| 7 | any | any | any | entry=1.10 | sl=1.11 | tp=1.12 | error `INVALID_LEVELS` |
| 8 | EURUSD | USD 1000, lev 1:100 | 1% | 1.1000 | 1.0950 | 1.1100 | margin = 0.02*100000*1.1/100 = 22 USD |

## UX requirements for the calculator screen
- One screen, no scrolling on a 390×844 phone for the main flow: instrument picker → entry/SL/TP → big **LOT SIZE** → key stats.
- Numeric keyboard (`inputmode="decimal"`), Enter moves to next field, paste-friendly, accepts comma decimals.
- Output updates on every keystroke; invalid states shown inline in red with the fix, never a blank screen.
- Quick risk chips (0.25 / 0.5 / 1 / 2 %) + custom; toggle % ↔ $.
- Optional "Pull live price" button fills entry (never auto-overwrites typed input).
- Copy-lot button; haptic/visual confirm; remembers last instrument & levels per instrument locally.
- Shows rate/price freshness ("USD/JPY 12 s ago").

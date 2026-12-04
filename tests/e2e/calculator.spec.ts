import { expect, test } from "@playwright/test";

test.describe("Risk Calculator UI — Golden Cases & Live FX / Prices", () => {
  test("computes Golden Case 1 (EURUSD 0.02 lots) offline at 390x844 with zero layout overflow", async ({
    page,
    context,
  }) => {
    await page.goto("/calculator", { waitUntil: "networkidle" });

    // Confirm offline capability: disable network completely before interacting
    await context.setOffline(true);

    // Check 390px mobile fit with zero horizontal overflow or initial vertical scroll
    const layoutMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(layoutMetrics.scrollWidth).toBeLessThanOrEqual(layoutMetrics.innerWidth);
    expect(layoutMetrics.scrollHeight).toBeLessThanOrEqual(layoutMetrics.innerHeight);

    // Test instant local instrument search while offline: search "xau", pick XAUUSD, then switch back to EURUSD
    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("xau");
    await expect(page.getByTestId("instrument-option-XAUUSD")).toBeVisible();
    await page.getByTestId("instrument-option-XAUUSD").click();
    await expect(page.getByTestId("instrument-picker-trigger")).toContainText("XAUUSD");

    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("eurusd");
    await page.getByTestId("instrument-option-EURUSD").click();
    await expect(page.getByTestId("instrument-picker-trigger")).toContainText("EURUSD");
    await expect(page.getByTestId("verified-spec-badge")).toBeVisible();

    // Fill Golden Case 1: USD 1000, lev 100, 1%, Entry 1.1000, SL 1.0950, TP 1.1100
    await page.getByTestId("balance-input").fill("1000");
    await page.getByTestId("currency-select").selectOption("USD");
    await page.getByTestId("leverage-input").fill("100");
    await page.getByTestId("risk-chip-1").click();

    await page.getByTestId("entry-input").fill("1.1000");
    await page.getByTestId("sl-input").fill("1.0950");
    await page.getByTestId("tp-input").fill("1.1100");

    // Assert Golden Case 1 outputs
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.02");
    await expect(page.getByTestId("direction-badge")).toHaveText("LONG");
    await expect(page.getByTestId("stat-risk")).toHaveText("10.00 USD");
    await expect(page.getByTestId("stat-profit")).toHaveText("+20.00 USD");
    await expect(page.getByTestId("stat-rr")).toHaveText("R:R 1:2.00");
    await expect(page.getByTestId("stat-pips")).toHaveText("50.0 / 100.0");
    await expect(page.getByTestId("stat-margin")).toHaveText("Margin 22.00");

    // Verify immediate recalculation on risk chip click + comma decimal input
    await page.getByTestId("risk-chip-2").click();
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.04");

    await page.getByTestId("entry-input").fill("1,1000");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.04");

    // Verify invalid level ordering blocks lot output and shows clear inline error
    await page.getByTestId("sl-input").fill("1.11");
    await page.getByTestId("tp-input").fill("1.12");
    await expect(page.getByTestId("lot-size-output")).toHaveText("—");
    await expect(page.getByTestId("calc-error")).toBeVisible();
  });

  test("computes JPY/EUR/GBP accounts via live FX cache and supports manual FX override", async ({
    page,
  }) => {
    await page.route("**/api/v1/fx/rates", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          data: {
            base: "USD",
            rates: { USD: 1, EUR: 0.9, GBP: 0.78, JPY: 150 },
            asOf: new Date().toISOString(),
            source: "frankfurter",
          },
          meta: { requestId: "e2e-fx-1" },
        }),
      });
    });

    await page.goto("/calculator", { waitUntil: "networkidle" });
    await expect(page.getByTestId("fx-status-pill")).toContainText("FX ");

    // Golden Case 3: USDJPY, USD 1000, $10 risk, Entry 150.00, SL 149.50, TP 151.00 -> 0.03 lots
    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("usdjpy");
    await page.getByTestId("instrument-option-USDJPY").click();

    await page.getByTestId("balance-input").fill("1000");
    await page.getByTestId("currency-select").selectOption("USD");
    await page.getByTestId("risk-mode-amount").click();
    await page.getByTestId("risk-input").fill("10");

    await page.getByTestId("entry-input").fill("150.00");
    await page.getByTestId("sl-input").fill("149.50");
    await page.getByTestId("tp-input").fill("151.00");

    await expect(page.getByTestId("lot-size-output")).toHaveText("0.03");
    await expect(page.getByTestId("direction-badge")).toHaveText("LONG");

    // Manual FX override changes computed lot size immediately and Auto resets back to cached FX
    await page.getByTestId("toggle-fx-override").click();
    await page.getByTestId("manual-fx-input").fill("0.005");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.04");
    await page.getByTestId("clear-manual-fx-button").click();
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.03");

    // Golden Case 6: EURUSD on EUR 1000 account (EUR=0.9), 1%, Entry 1.1000, SL 1.0950, TP 1.1100 -> 0.02 lots
    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("eurusd");
    await page.getByTestId("instrument-option-EURUSD").click();

    await page.getByTestId("currency-select").selectOption("EUR");
    await page.getByTestId("risk-chip-1").click();
    await page.getByTestId("entry-input").fill("1.1000");
    await page.getByTestId("sl-input").fill("1.0950");
    await page.getByTestId("tp-input").fill("1.1100");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.02");

    // GBP account check: EURUSD on GBP 1000 (GBP=0.78), 1% -> lossPerLot=390 -> floor(10/390, 0.01)=0.02
    await page.getByTestId("currency-select").selectOption("GBP");
    await expect(page.getByTestId("toggle-fx-override")).toContainText("USD/GBP 0.7800");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.02");
  });

  test("Pull live price fills entry and degrades gracefully with manual inputs on provider failure", async ({
    page,
  }) => {
    await page.route("**/api/v1/fx/rates", async (route) => {
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: {
            code: "PROVIDER_UNAVAILABLE",
            message: "Unable to fetch live FX rates from upstream providers.",
          },
        }),
      });
    });

    await page.route("**/api/v1/prices*", async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("symbols") === "XAUUSD") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            data: {
              prices: [
                {
                  symbol: "XAUUSD",
                  price: 2650.5,
                  asOf: new Date().toISOString(),
                  source: "yahoo",
                },
              ],
              asOf: new Date().toISOString(),
              source: "yahoo",
            },
            meta: { requestId: "e2e-px-1" },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: {
            code: "PROVIDER_UNAVAILABLE",
            message: "Live price providers unavailable. Enter Entry Price manually.",
          },
        }),
      });
    });

    await page.goto("/calculator", { waitUntil: "networkidle" });
    await expect(page.getByTestId("fx-status-pill")).toHaveText("FX Offline");

    // Pull live price fills XAUUSD entry
    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("xau");
    await page.getByTestId("instrument-option-XAUUSD").click();

    await page.getByTestId("pull-live-price-button").click();
    await expect(page.getByTestId("entry-input")).toHaveValue("2650.50");
    await expect(page.getByTestId("price-status-message")).toContainText("yahoo");

    // Switch to USDJPY: FX failed (offline) + live price fails -> graceful messages & manual override computes 0.03
    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("usdjpy");
    await page.getByTestId("instrument-option-USDJPY").click();

    await page.getByTestId("entry-input").fill("150.00");
    await page.getByTestId("sl-input").fill("149.50");
    await page.getByTestId("tp-input").fill("151.00");
    await page.getByTestId("risk-mode-amount").click();
    await page.getByTestId("risk-input").fill("10");

    // Provider error should NOT overwrite typed Entry Price
    await page.getByTestId("pull-live-price-button").click();
    await expect(page.getByTestId("price-status-message")).toContainText(/manual/i);
    await expect(page.getByTestId("entry-input")).toHaveValue("150.00");

    // FX Unavailable prompt allows manual rate entry (directly or flipped USD/JPY = 150) to unblock calculation
    await expect(page.getByTestId("calc-error")).toBeVisible();
    await page.getByTestId("flip-fx-pair-button").click();
    await expect(page.getByTestId("flip-fx-pair-button")).toContainText("USD/JPY");
    await page.getByTestId("manual-fx-input").fill("150");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.03");
  });
});

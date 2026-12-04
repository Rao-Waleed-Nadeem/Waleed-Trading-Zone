import { expect, test } from "@playwright/test";

test.describe("Risk Calculator UI — Golden Case 1 & Offline Mobile Smoke", () => {
  test("computes Golden Case 1 (EURUSD 0.02 lots) offline at 390x844 with zero layout overflow", async ({
    page,
    context,
  }) => {
    await page.goto("/calculator", { waitUntil: "networkidle" });

    // Confirm offline capability: disable network completely before interacting
    await context.setOffline(true);

    // Check 390px mobile fit with zero horizontal overflow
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
    await expect(page.getByTestId("verify-spec-badge")).toBeVisible();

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
});

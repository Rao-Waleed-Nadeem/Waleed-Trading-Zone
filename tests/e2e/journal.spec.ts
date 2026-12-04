import { expect, test } from "@playwright/test";

test.describe("Save Plan to Journal & Trade Lifecycle (T15)", () => {
  test("saves a planned trade from calculator, marks open, closes with exit price -> P&L -> balance event, and persists offline", async ({
    page,
    context,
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
          meta: { requestId: "e2e-t15-fx" },
        }),
      });
    });

    await page.goto("/calculator", { waitUntil: "networkidle" });

    // Create a fresh account (1000 USD, 100x, 1%) so balance events can be verified
    await page.getByTestId("calculator-new-account-button").click();
    await expect(page.getByTestId("account-wizard-dialog")).toBeVisible();

    await page.getByTestId("wizard-name-input").fill("Journal USD");
    await page.getByTestId("wizard-currency-USD").click();
    await page.getByTestId("wizard-next-button").click();

    await page.getByTestId("wizard-balance-input").fill("1000");
    await page.getByTestId("wizard-leverage-input").fill("100");
    await page.getByTestId("wizard-next-button").click();

    await page.getByTestId("wizard-risk-mode-percent").click();
    await page.getByTestId("wizard-risk-input").fill("1");
    await page.getByTestId("wizard-submit-button").click();

    // Calculate Golden Case 1 (EURUSD LONG, 0.02 lots, Risk 10 USD, TP +20 USD, R:R 1:2.00)
    await page.getByTestId("entry-input").fill("1.1000");
    await page.getByTestId("sl-input").fill("1.0950");
    await page.getByTestId("tp-input").fill("1.1100");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.02");

    // Save plan to journal
    await expect(page.getByTestId("save-plan-button")).toBeEnabled();
    await page.getByTestId("save-plan-button").click();
    await expect(page.getByTestId("save-plan-button")).toContainText("Saved");

    // Navigate to /journal and verify the planned trade card
    await page.getByTestId("journal-nav-link").click();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.getByTestId("journal-trades-list")).toBeVisible();

    const firstCard = page.locator('[data-testid^="trade-card-"]').first();
    await expect(firstCard).toBeVisible();
    await expect(firstCard).toContainText("EURUSD");
    await expect(firstCard).toContainText("LONG");
    await expect(firstCard).toContainText("0.02");
    await expect(firstCard).toContainText("1:2.00");
    await expect(firstCard.locator('[data-testid^="trade-status-"]')).toHaveText(/planned/i);

    // Mark Open
    await firstCard.locator('[data-testid^="mark-open-"]').click();
    await expect(firstCard.locator('[data-testid^="trade-status-"]')).toHaveText(/open/i);

    // Close Trade at TP 1.1100 -> Net P&L +20.00 USD
    await firstCard.locator('[data-testid^="close-trade-"]').click();
    await firstCard.locator('[data-testid^="exit-price-input-"]').fill("1.1100");
    await expect(firstCard.locator('[data-testid^="preview-pnl-"]')).toContainText("+20.00 USD");

    await firstCard.locator('[data-testid^="confirm-close-"]').click();
    await expect(firstCard.locator('[data-testid^="trade-status-"]')).toHaveText(/closed/i);
    await expect(firstCard.locator('[data-testid^="trade-pnl-"]')).toContainText("+20.00 USD");

    // Verify status filter tabs
    await page.getByTestId("journal-filter-closed").click();
    await expect(firstCard).toBeVisible();
    await page.getByTestId("journal-filter-open").click();
    await expect(page.getByTestId("journal-empty-state")).toBeVisible();
    await page.getByTestId("journal-filter-all").click();

    // Verify offline persistence after reload (ensure SW is ready before toggling offline)
    await page.evaluate(async () => {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.locator('[data-testid^="trade-card-"]').first()).toContainText("+20.00 USD");
    await context.setOffline(false);

    // Return to Calculator and verify account balance updated from 1000 -> 1020
    await page.getByTestId("back-to-calculator-link").click();
    await expect(page.getByTestId("balance-input")).toHaveValue("1020");

    // Verify audit trail on /accounts has the +20.00 trade balance event
    await page.getByTestId("accounts-nav-link").click();
    await expect(page.getByTestId("balance-events-section")).toContainText("+20.00");
    await expect(page.getByTestId("balance-events-section")).toContainText(
      "EURUSD LONG 0.02 lots closed @ 1.11"
    );
  });
});

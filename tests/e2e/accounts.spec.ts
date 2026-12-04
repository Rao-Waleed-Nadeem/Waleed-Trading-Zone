import { expect, test } from "@playwright/test";

test.describe("Accounts, Wizard, Auth Status & Cloud Sync (T09)", () => {
  test("creates accounts offline via wizard, switches active account in calculator, records balance_events, and enforces mandatory inputs", async ({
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
          meta: { requestId: "e2e-t09-fx" },
        }),
      });
    });

    await page.goto("/calculator", { waitUntil: "networkidle" });

    // Create first account directly from Calculator inline Wizard
    await page.getByTestId("calculator-new-account-button").click();
    await expect(page.getByTestId("account-wizard-dialog")).toBeVisible();

    await page.getByTestId("wizard-name-input").fill("VebsonFX EUR");
    await page.getByTestId("wizard-currency-EUR").click();
    await page.getByTestId("wizard-next-button").click();

    await page.getByTestId("wizard-balance-input").fill("5000");
    await page.getByTestId("wizard-leverage-input").fill("50");
    await page.getByTestId("wizard-next-button").click();

    await page.getByTestId("wizard-risk-mode-percent").click();
    await page.getByTestId("wizard-risk-input").fill("2");
    await page.getByTestId("wizard-submit-button").click();

    // Calculator immediately pulls active account values & calculates EURUSD (5000 EUR, 2% = 100 EUR -> 0.22 lots)
    await expect(page.getByTestId("balance-input")).toHaveValue("5000");
    await expect(page.getByTestId("currency-select")).toHaveValue("EUR");
    await expect(page.getByTestId("leverage-input")).toHaveValue("50");
    await expect(page.getByTestId("risk-input")).toHaveValue("2");

    await page.getByTestId("entry-input").fill("1.1000");
    await page.getByTestId("sl-input").fill("1.0950");
    await page.getByTestId("tp-input").fill("1.1100");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.22");

    // Mandatory inputs enforcement: invalid balance/risk/levels block lot output and disable Copy
    await page.getByTestId("balance-input").fill("0");
    await expect(page.getByTestId("lot-size-output")).toHaveText("—");
    await expect(page.getByTestId("copy-lot-button")).toBeDisabled();
    await expect(page.getByTestId("calc-error")).toBeVisible();

    await page.getByTestId("balance-input").fill("5000");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.22");

    await page.getByTestId("risk-input").fill("150");
    await expect(page.getByTestId("lot-size-output")).toHaveText("—");
    await expect(page.getByTestId("copy-lot-button")).toBeDisabled();
    await expect(page.getByTestId("calc-error")).toBeVisible();

    await page.getByTestId("risk-input").fill("2");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.22");

    // Visit /accounts to verify local persistence, balance_events, second account creation & Deposit adjustment
    await page.getByTestId("accounts-nav-link").click();
    await expect(page.getByTestId("auth-sync-card")).toContainText("Local-Only Mode");
    await expect(page.getByTestId("balance-events-section")).toContainText("VebsonFX EUR");
    await expect(page.getByTestId("balance-events-section")).toContainText("+5000.00");

    // Create 2nd account via /accounts Wizard
    await page.getByTestId("open-wizard-button").click();
    await page.getByTestId("wizard-name-input").fill("Scalp USD");
    await page.getByTestId("wizard-currency-USD").click();
    await page.getByTestId("wizard-next-button").click();
    await page.getByTestId("wizard-balance-input").fill("1000");
    await page.getByTestId("wizard-leverage-input").fill("100");
    await page.getByTestId("wizard-next-button").click();
    await page.getByTestId("wizard-risk-mode-amount").click();
    await page.getByTestId("wizard-risk-input").fill("10");
    await page.getByTestId("wizard-submit-button").click();

    // Deposit +500 onto active Scalp USD account and verify audit event
    await page.locator('[data-testid^="adjust-balance-toggle-"]').first().click();
    await page.getByTestId("adjust-balance-amount-input").fill("500");
    await page.getByTestId("adjust-balance-submit-button").click();
    await expect(page.getByTestId("balance-events-section")).toContainText("+500.00");

    // Reload /accounts to confirm Dexie persistence across sessions, then return to Calculator
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("balance-events-section")).toContainText("+500.00");

    await page.getByTestId("back-to-calculator-link").click();
    await expect(page.getByTestId("balance-input")).toHaveValue("1500");
    await expect(page.getByTestId("currency-select")).toHaveValue("USD");
  });

  test("syncs cloud accounts across devices when authenticated", async ({ page }) => {
    const cloudAccountId = "00000000-0000-4000-8000-000000000777";
    const cloudEventId = "00000000-0000-4000-8000-000000000888";
    const nowIso = new Date().toISOString();

    await page.route("**/api/auth/session", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: {
            id: "00000000-0000-4000-8000-000000000001",
            name: "Waleed Trader",
            email: "waleed@example.com",
          },
          expires: "2099-01-01T00:00:00.000Z",
        }),
      });
    });

    await page.route("**/api/auth/providers", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          github: { id: "github", name: "GitHub", type: "oauth" },
        }),
      });
    });

    await page.route("**/api/v1/sync", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          data: {
            accounts: [
              {
                id: cloudAccountId,
                name: "Cloud Synced Live",
                currency: "USD",
                balance: 2500,
                leverage: 200,
                defaultRiskMode: "percent",
                defaultRiskValue: 1,
                isDefault: true,
                archivedAt: null,
                clientUpdatedAt: nowIso,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
            ],
            balanceEvents: [
              {
                id: cloudEventId,
                tradingAccountId: cloudAccountId,
                delta: 2500,
                balanceAfter: 2500,
                reason: "deposit",
                note: "Initial synced balance",
                createdAt: nowIso,
                updatedAt: nowIso,
              },
            ],
            syncedAt: nowIso,
          },
          meta: { requestId: "e2e-sync-1" },
        }),
      });
    });

    await page.goto("/accounts", { waitUntil: "networkidle" });
    await expect(page.getByTestId("auth-sync-card")).toContainText("Waleed Trader");
    await expect(page.getByTestId(`account-card-${cloudAccountId}`)).toContainText(
      "Cloud Synced Live"
    );

    await page.getByTestId("back-to-calculator-link").click();
    await expect(page.getByTestId("balance-input")).toHaveValue("2500");
    await expect(page.getByTestId("leverage-input")).toHaveValue("200");
    await expect(page.getByTestId("active-account-select")).toContainText("Cloud Synced Live");
  });
});

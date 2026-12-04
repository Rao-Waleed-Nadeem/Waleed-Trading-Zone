import { expect, test } from "@playwright/test";

test.describe("Instrument Lookup, Auto-Add & Spec Verification (T10)", () => {
  test("adds AAPL and SOLUSD via online lookup, verifies specs, and remains usable offline after reload", async ({
    page,
    context,
  }) => {
    await page.route("**/api/v1/instruments/lookup", async (route) => {
      const postData = route.request().postDataJSON() as { query?: string };
      const q = (postData?.query ?? "").trim().toUpperCase();

      if (q === "AAPL") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            data: {
              query: "AAPL",
              candidates: [
                {
                  symbol: "AAPL",
                  name: "Apple Inc.",
                  assetClass: "stock",
                  quoteCcy: "USD",
                  exchange: "NASDAQ",
                  yahooSymbol: "AAPL",
                  source: "yahoo",
                  proposedSpec: {
                    contractSize: 1,
                    pipSize: 0.01,
                    digits: 2,
                    volumeMin: 1,
                    volumeStep: 1,
                    volumeMax: 10000,
                  },
                  confidence: 0.96,
                  needsVerification: true,
                },
              ],
            },
            meta: { requestId: "e2e-lookup-aapl" },
          }),
        });
        return;
      }

      if (q === "SOLUSD") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            data: {
              query: "SOLUSD",
              candidates: [
                {
                  symbol: "SOLUSD",
                  name: "Solana / US Dollar",
                  assetClass: "crypto",
                  baseCcy: "SOL",
                  quoteCcy: "USD",
                  exchange: "Binance",
                  yahooSymbol: "SOL-USD",
                  binanceSymbol: "SOLUSDT",
                  source: "binance",
                  proposedSpec: {
                    contractSize: 1,
                    pipSize: 0.01,
                    digits: 2,
                    volumeMin: 0.01,
                    volumeStep: 0.01,
                    volumeMax: 100,
                  },
                  confidence: 0.95,
                  needsVerification: true,
                },
              ],
            },
            meta: { requestId: "e2e-lookup-sol" },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          data: { query: q, candidates: [] },
          meta: { requestId: "e2e-empty" },
        }),
      });
    });

    await page.goto("/calculator", { waitUntil: "networkidle" });

    // 1) Lookup & one-tap Add AAPL
    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("AAPL");
    await expect(page.getByTestId("search-online-button")).toBeVisible();
    await page.getByTestId("search-online-button").click();

    await expect(page.getByTestId("lookup-candidate-AAPL")).toBeVisible();
    await page.getByTestId("add-candidate-AAPL").click();

    await expect(page.getByTestId("instrument-picker-trigger")).toContainText("AAPL");
    await expect(page.getByTestId("verify-spec-badge")).toBeVisible();

    // Verify calculation on AAPL (Balance 1000, 1% = 10, Entry 200, SL 195, TP 215 -> 2 shares)
    await page.getByTestId("entry-input").fill("200");
    await page.getByTestId("sl-input").fill("195");
    await page.getByTestId("tp-input").fill("215");
    await expect(page.getByTestId("lot-size-output")).toHaveText("2");

    // 2) Lookup & one-tap Add SOLUSD + verify specs in Spec Editor
    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("SOLUSD");
    await page.getByTestId("search-online-button").click();
    await page.getByTestId("add-candidate-SOLUSD").click();

    await expect(page.getByTestId("instrument-picker-trigger")).toContainText("SOLUSD");
    await expect(page.getByTestId("verify-spec-badge")).toBeVisible();

    await page.getByTestId("edit-spec-button").click();
    await expect(page.getByTestId("instrument-spec-dialog")).toBeVisible();
    await page.getByTestId("spec-verified-toggle").click();
    await page.getByTestId("spec-save-button").click();

    await expect(page.getByTestId("verified-spec-badge")).toBeVisible();

    // 3) Reload & go offline — verify both AAPL and SOLUSD remain cached and work offline!
    await page.reload({ waitUntil: "networkidle" });
    await context.setOffline(true);

    await expect(page.getByTestId("instrument-picker-trigger")).toContainText("SOLUSD");
    await expect(page.getByTestId("verified-spec-badge")).toBeVisible();

    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("aapl");
    await expect(page.getByTestId("instrument-option-AAPL")).toBeVisible();
    await page.getByTestId("instrument-option-AAPL").click();
    await expect(page.getByTestId("lot-size-output")).toHaveText("2");
  });

  test("handles lookup provider outage gracefully and allows manual instrument add", async ({
    page,
  }) => {
    await page.route("**/api/v1/instruments/lookup", async (route) => {
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: {
            code: "PROVIDER_UNAVAILABLE",
            message:
              "Online instrument lookup providers are unavailable right now. You can enter specs manually.",
          },
        }),
      });
    });

    await page.goto("/calculator", { waitUntil: "networkidle" });
    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("USDPKR");
    await page.getByTestId("search-online-button").click();

    await expect(page.getByTestId("lookup-error")).toContainText("unavailable");
    await page.getByTestId("add-manual-instrument-button").click();

    await expect(page.getByTestId("instrument-spec-dialog")).toBeVisible();
    await page.getByTestId("spec-save-button").click();
    await expect(page.getByTestId("instrument-picker-trigger")).toContainText("USDPKR");
  });
});

import { expect, test } from "@playwright/test";

test.describe("Broker Profiles & Spec Verification (T11)", () => {
  test("prefills VebsonFX, verifies/edits specs in-place, and switching profiles changes lot sizing", async ({
    page,
    context,
  }) => {
    await page.goto("/calculator", { waitUntil: "networkidle" });

    // 1) Calculator prefilled with VebsonFX broker profile & standard-verified XAUUSD shows "verified"
    const profileSelect = page.getByTestId("calculator-broker-profile-select");
    await expect(profileSelect).toBeVisible();
    await expect(profileSelect).toContainText("VebsonFX");

    await page.getByTestId("instrument-picker-trigger").click();
    await page.getByTestId("instrument-search-input").fill("xauusd");
    await page.getByTestId("instrument-option-XAUUSD").click();
    await expect(page.getByTestId("verified-spec-badge")).toBeVisible();

    // Enter Golden XAUUSD setup: Balance 10000, 1% ($100), Entry 2600, SL 2590, TP 2620 => 0.10 lots (CS=100)
    await page.getByTestId("balance-input").fill("10000");
    await page.getByTestId("currency-select").selectOption("USD");
    await page.getByTestId("leverage-input").fill("100");
    await page.getByTestId("risk-chip-1").click();
    await page.getByTestId("entry-input").fill("2600");
    await page.getByTestId("sl-input").fill("2590");
    await page.getByTestId("tp-input").fill("2620");

    await expect(page.getByTestId("lot-size-output")).toHaveText("0.10");

    // 2) Navigate to Verify Specs (/specs), verify toggling verified/unverified under VebsonFX
    await page.getByTestId("specs-nav-link").click();
    await page.waitForURL("**/specs");

    await expect(page.getByTestId("broker-profile-select")).toContainText("VebsonFX");
    await page.getByTestId("specs-search-input").fill("XAUUSD");
    await expect(page.getByTestId("spec-row-verified-XAUUSD")).toBeVisible();

    await page.getByTestId("spec-row-verify-toggle-XAUUSD").click();
    await expect(page.getByTestId("spec-row-unverified-XAUUSD")).toBeVisible();

    await page.getByTestId("spec-row-verify-toggle-XAUUSD").click();
    await expect(page.getByTestId("spec-row-verified-XAUUSD")).toBeVisible();

    // 3) Create a second broker profile with a 10x micro contract override & alias, left unverified
    await page.getByTestId("new-broker-profile-button").click();
    await page.getByTestId("create-profile-name-input").fill("Broker B Cent");
    await page.getByTestId("create-profile-notes-input").fill("10 oz gold lot");
    await page.getByTestId("create-profile-submit").click();

    await expect(page.getByTestId("broker-profile-select")).toContainText("Broker B Cent");
    await expect(page.getByTestId("spec-row-unverified-XAUUSD")).toBeVisible();

    await page.getByTestId("spec-row-edit-XAUUSD").click();
    await expect(page.getByTestId("spec-row-editor-XAUUSD")).toBeVisible();
    await page.getByTestId("spec-edit-contractSize-XAUUSD").fill("10");
    await page.getByTestId("spec-edit-symbolAlias-XAUUSD").fill("GOLD.m");
    await page.getByTestId("spec-edit-save-XAUUSD").click();

    await expect(page.getByTestId("spec-row-alias-XAUUSD")).toHaveText("GOLD.m");
    await expect(page.getByTestId("spec-row-unverified-XAUUSD")).toBeVisible();

    // 4) Return to Calculator: Broker B Cent shows "verify spec", alias "GOLD.m", and 1.00 lot!
    await page.getByTestId("back-to-calculator-link").click();
    await page.waitForURL("**/calculator");

    await expect(page.getByTestId("selected-symbol-alias")).toHaveText("GOLD.m");
    await expect(page.getByTestId("verify-spec-badge")).toBeVisible();
    await expect(page.getByTestId("lot-size-output")).toHaveText("1.00");

    // 5) Switch back to VebsonFX on Calculator -> badge turns "verified" & lot size returns to 0.10
    const vebsonOptionValue = await page
      .getByTestId("calculator-broker-profile-select")
      .locator("option", { hasText: "VebsonFX" })
      .getAttribute("value");
    expect(vebsonOptionValue).toBeTruthy();

    await page.getByTestId("calculator-broker-profile-select").selectOption(vebsonOptionValue!);
    await expect(page.getByTestId("verified-spec-badge")).toBeVisible();
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.10");

    // 6) Switch back to Broker B Cent, reload & verify offline persistence
    const centOptionValue = await page
      .getByTestId("calculator-broker-profile-select")
      .locator("option", { hasText: "Broker B Cent" })
      .getAttribute("value");
    await page.getByTestId("calculator-broker-profile-select").selectOption(centOptionValue!);
    await expect(page.getByTestId("lot-size-output")).toHaveText("1.00");

    await page.reload({ waitUntil: "networkidle" });
    await context.setOffline(true);

    await expect(page.getByTestId("selected-symbol-alias")).toHaveText("GOLD.m");
    await expect(page.getByTestId("verify-spec-badge")).toBeVisible();
    await expect(page.getByTestId("lot-size-output")).toHaveText("1.00");
  });
});

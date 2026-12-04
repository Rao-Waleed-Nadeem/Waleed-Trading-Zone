import { expect, test } from "@playwright/test";

test.describe("PWA Installability, Airplane-Mode Reload & Input-to-Paint Perf (T12)", () => {
  test("serves valid manifest + icons, registers service worker, survives offline reload, and paints < 16 ms", async ({
    page,
    context,
  }) => {
    // 1) Manifest and icons are reachable with valid PWA metadata
    const manifestRes = await page.request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      icons: Array<{ src: string; sizes?: string; type?: string }>;
    };
    expect(manifest.name).toBe("Waleed Trading Zone");
    expect(manifest.start_url).toBe("/calculator");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.some((i) => i.sizes === "192x192" && i.type === "image/png")).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === "512x512" && i.type === "image/png")).toBe(true);

    for (const icon of manifest.icons) {
      const iconRes = await page.request.get(icon.src);
      expect(iconRes.status()).toBe(200);
    }

    // 2) Visit /calculator and wait until service worker is active and controlling the client
    await page.goto("/calculator", { waitUntil: "networkidle" });
    await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) {
        throw new Error("ServiceWorker unsupported");
      }
      await navigator.serviceWorker.ready;
    });

    // Give SW postMessage asset precaching a brief moment to settle
    await page.waitForTimeout(400);

    // 3) Measure input-to-paint latency (< 16 ms budget) during interactive entry updates
    await page.getByTestId("balance-input").fill("1000");
    await page.getByTestId("risk-chip-1").click();
    await page.getByTestId("entry-input").fill("1.1000");
    await page.getByTestId("sl-input").fill("1.0950");
    await page.getByTestId("tp-input").fill("1.1100");
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.02");

    const commitLatenciesMs = await page.evaluate(async () => {
      const entryInput = document.querySelector<HTMLInputElement>('[data-testid="entry-input"]');
      const lotOutput = document.querySelector<HTMLElement>('[data-testid="lot-size-output"]');
      if (!entryInput || !lotOutput) throw new Error("Missing calculator DOM nodes");
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (!setter) throw new Error("Missing HTMLInputElement value setter");

      const samples: number[] = [];
      // Each entry price relative to SL 1.0950 yields a distinct lot size (0.04 -> 0.10 -> 0.05 -> 0.20 -> 0.02)
      const testPrices = ["1.0975", "1.0960", "1.0970", "1.0955", "1.1000"];

      for (const price of testPrices) {
        const previousLots = lotOutput.textContent;
        const duration = await new Promise<number>((resolve) => {
          const observer = new MutationObserver(() => {
            if (lotOutput.textContent !== previousLots) {
              observer.disconnect();
              resolve(performance.now() - start);
            }
          });
          observer.observe(lotOutput, { childList: true, characterData: true, subtree: true });

          const start = performance.now();
          setter.call(entryInput, price);
          entryInput.dispatchEvent(new Event("input", { bubbles: true }));
        });
        samples.push(duration);
      }
      return samples;
    });

    const sorted = [...commitLatenciesMs].sort((a, b) => a - b);
    const medianMs = sorted[Math.floor(sorted.length / 2)]!;
    expect(medianMs).toBeLessThan(16);

    // 4) Enable airplane mode (offline) and perform a FULL cold page reload!
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("lot-size-output")).toHaveText("0.02");

    // Recompute offline on keystroke after offline cold reload
    await page.getByTestId("risk-chip-2").click();
    await expect(page.getByTestId("lot-size-output")).toHaveText("0.04");
  });
});

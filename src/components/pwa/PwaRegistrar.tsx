"use client";

import { useEffect } from "react";

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;
    let idleHandle: number | null = null;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    async function register() {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
        });

        await navigator.serviceWorker.ready;
        if (cancelled) return;

        // Warm already-loaded static build chunks & routes so airplane-mode reload works even after first visit.
        const origin = window.location.origin;
        const resourceUrls = performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter(
            (name) =>
              name.startsWith(`${origin}/_next/static/`) || name.startsWith(`${origin}/icons/`)
          );

        const target = navigator.serviceWorker.controller ?? registration.active;
        if (target && resourceUrls.length > 0) {
          target.postMessage({
            type: "PRECACHE_URLS",
            urls: Array.from(new Set(resourceUrls)),
          });
        }
      } catch {
        // Ignore service worker registration errors in unsupported contexts
      }
    }

    const scheduleRegistration = () => {
      if (cancelled) return;
      void register();
    };

    if (typeof window.requestIdleCallback === "function") {
      idleHandle = window.requestIdleCallback(scheduleRegistration, { timeout: 600 });
    } else {
      timeoutHandle = setTimeout(scheduleRegistration, 250);
    }

    return () => {
      cancelled = true;
      if (idleHandle !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleHandle);
      }
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
    };
  }, []);

  return null;
}

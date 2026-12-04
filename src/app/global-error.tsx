"use client";

import { useEffect } from "react";

export default function GlobalErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "error",
        event: "ui.global_error_boundary",
        name: error.name,
        message: error.message,
        digest: error.digest ?? null,
      })
    );
  }, [error]);

  return (
    <html lang="en" className="dark">
      <body className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-neutral-950 px-4 text-center text-neutral-100">
        <h1 className="text-base font-semibold">Application Error</h1>
        <p className="max-w-sm text-xs text-neutral-400">
          Something unexpected happened while loading Waleed Trading Zone.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
        >
          Reload view
        </button>
      </body>
    </html>
  );
}

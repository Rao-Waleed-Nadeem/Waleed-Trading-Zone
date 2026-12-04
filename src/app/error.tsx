"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangleIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppErrorBoundary({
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
        event: "ui.error_boundary",
        name: error.name,
        message: error.message,
        digest: error.digest ?? null,
      })
    );
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="flex size-12 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-300">
        <AlertTriangleIcon className="size-6" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-base font-semibold text-foreground">Something went wrong</h1>
        <p className="text-xs text-muted-foreground">
          An unexpected rendering error occurred. Your local risk settings and offline cache are
          safe.
        </p>
        {error.digest && (
          <p className="font-mono text-[10px] text-muted-foreground">Ref: {error.digest}</p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" onClick={() => reset()} className="gap-1.5 text-xs">
          <RotateCcwIcon className="size-3.5" />
          Try again
        </Button>
        <Link
          href="/calculator"
          className="inline-flex h-8 items-center rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          Back to Calculator
        </Link>
      </div>
    </main>
  );
}

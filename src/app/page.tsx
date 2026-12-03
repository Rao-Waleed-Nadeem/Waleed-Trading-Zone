import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between px-4 py-8">
      <div className="space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
          <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
          Bootstrap Ready
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Waleed Trading Zone</h1>
          <p className="text-sm text-muted-foreground">
            Ultra-fast, mobile-first position sizing and risk-management calculator. Client-side
            calculations with zero perceived latency.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <h2 className="text-sm font-medium">Next Steps</h2>
          <p className="text-xs text-muted-foreground">
            Core infrastructure, risk calculation engine, and the interactive calculator UI are
            scheduled in the upcoming build tasks.
          </p>
          <Button size="lg" className="h-11 w-full" disabled>
            Risk Calculator Coming Soon
          </Button>
        </div>
      </div>

      <footer className="pt-8 text-xs text-muted-foreground">
        Built for fast execution alongside your trading terminal.
      </footer>
    </main>
  );
}

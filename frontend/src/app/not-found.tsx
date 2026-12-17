import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <main
      id="main-content"
      className="flex min-h-screen flex-col items-center justify-center px-4 py-16 text-center"
    >
      <div className="max-w-md space-y-4 rounded-lg border border-border bg-card p-6">
        <div
          aria-hidden="true"
          className="mx-auto flex size-10 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground"
        >
          <Compass className="size-5" />
        </div>
        <p className="font-mono text-xs font-medium text-muted-foreground">
          404 · Route not available
        </p>
        <h1 className="text-lg font-semibold tracking-tight text-foreground">
          Page not found
        </h1>
        <p className="text-sm text-muted-foreground">
          This route does not exist yet or has not been implemented in the
          current foundation phase.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Button asChild size="sm">
            <Link href="/dashboard">Open Workspace</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to Home
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

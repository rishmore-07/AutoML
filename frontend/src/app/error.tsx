"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface RootErrorProps {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}

export default function RootError({ error, reset }: RootErrorProps) {
  return (
    <main
      id="main-content"
      className="flex min-h-screen flex-col items-center justify-center px-4 py-16 text-center"
    >
      <div className="max-w-md space-y-4 rounded-lg border border-border bg-card p-6">
        <div
          aria-hidden="true"
          className="mx-auto flex size-10 items-center justify-center rounded-md border border-destructive/30 bg-destructive/10 text-destructive"
        >
          <AlertTriangle className="size-5" />
        </div>
        <h1 className="text-lg font-semibold tracking-tight text-foreground">
          Something went wrong
        </h1>
        <p className="text-sm text-muted-foreground">
          An unexpected rendering error occurred in the interface. No internal
          data was modified.
        </p>
        {error.digest ? (
          <p className="font-mono text-xs text-muted-foreground">
            Reference: {error.digest}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Button type="button" onClick={reset} size="sm">
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Try again
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/">Return home</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function DemoError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="space-y-4 rounded-lg border border-border bg-card p-6"
    >
      <h1 className="text-xl font-semibold">Sample view unavailable</h1>
      <p className="text-sm text-muted-foreground">
        The demonstration module could not be displayed. Try again or return to
        the sample project directory.
      </p>
      <div className="flex gap-3">
        <Button onClick={reset}>Retry view</Button>
        <Button asChild variant="outline">
          <Link href="/demo">Sample projects</Link>
        </Button>
      </div>
    </div>
  );
}

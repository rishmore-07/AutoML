import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  readonly icon: ReactNode;
  readonly title: string;
  readonly description: string;
  readonly note?: string;
  readonly actions?: ReactNode;
  readonly className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  note,
  actions,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card/60 px-6 py-12 text-center",
        className
      )}
    >
      <div
        aria-hidden="true"
        className="mb-4 flex size-11 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"
      >
        {icon}
      </div>
      <h2 className="text-base font-semibold tracking-tight text-foreground">
        {title}
      </h2>
      <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
        {description}
      </p>
      {note ? (
        <p className="mt-3 max-w-md rounded-md border border-border bg-muted/60 px-3 py-2 font-mono text-xs text-muted-foreground">
          {note}
        </p>
      ) : null}
      {actions ? (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

import Link from "next/link";
import { cn } from "@/lib/utils";

interface AppLogoProps {
  readonly href?: string;
  readonly className?: string;
  readonly showBadge?: boolean;
}

export function AppLogo({
  href = "/",
  className,
  showBadge = false,
}: AppLogoProps) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 rounded-md font-semibold tracking-tight text-foreground transition-colors hover:opacity-90",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-7 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="2"
            y="2"
            width="5"
            height="5"
            rx="1"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <rect
            x="9"
            y="2"
            width="5"
            height="5"
            rx="1"
            fill="currentColor"
            fillOpacity="0.25"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <rect
            x="2"
            y="9"
            width="12"
            height="5"
            rx="1"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
      </span>
      <span className="text-sm sm:text-base">AutoML Studio</span>
      {showBadge ? (
        <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
          v1.1
        </span>
      ) : null}
    </Link>
  );
}

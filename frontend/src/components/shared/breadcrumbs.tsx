import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { BreadcrumbSegment } from "@/types/workspace";
import { cn } from "@/lib/utils";

interface BreadcrumbsProps {
  readonly items: readonly BreadcrumbSegment[];
  readonly className?: string;
}

export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <nav aria-label="Breadcrumb" className={cn("min-w-0", className)}>
      <ol className="flex items-center gap-1.5 overflow-x-auto text-sm whitespace-nowrap">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li
              key={`${item.label}-${index}`}
              className="inline-flex shrink-0 items-center gap-1.5"
            >
              {index > 0 ? (
                <ChevronRight
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              ) : null}
              {item.href && !item.current && !isLast ? (
                <Link
                  href={item.href}
                  title={item.label}
                  className="block max-w-40 truncate rounded px-1 py-0.5 text-muted-foreground transition-colors hover:text-foreground"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={item.current || isLast ? "page" : undefined}
                  className={cn(
                    "block max-w-44 truncate px-1 py-0.5",
                    item.current || isLast
                      ? "font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                  title={item.label}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, FolderKanban, LogOut, Menu } from "lucide-react";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { HeaderSystemStatusPill } from "@/components/system/system-status";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/live/auth";
import {
  DEFAULT_PROJECT_CONTEXT,
  buildBreadcrumbs,
  describeProjectContext,
} from "@/lib/navigation";
import type { ProjectContextState } from "@/types/workspace";

interface AppHeaderProps {
  readonly onOpenMobileNav: () => void;
  readonly mobileNavOpen: boolean;
  readonly projectContext?: ProjectContextState;
}

export function AppHeader({
  onOpenMobileNav,
  mobileNavOpen,
  projectContext = DEFAULT_PROJECT_CONTEXT,
}: AppHeaderProps) {
  const pathname = usePathname() || "/dashboard";
  const breadcrumbs = buildBreadcrumbs(pathname, projectContext);
  const projectSummary = describeProjectContext(projectContext);
  const auth = useAuth();

  return (
    <header className="sticky top-0 z-30 flex h-[var(--header-height)] items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="lg:hidden"
          aria-expanded={mobileNavOpen}
          aria-controls="workspace-mobile-drawer"
          aria-label="Open workspace navigation"
          onClick={onOpenMobileNav}
        >
          <Menu className="size-4" aria-hidden="true" />
        </Button>

        <Breadcrumbs items={breadcrumbs} />
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={projectContext.mode === "demo" ? "/demo" : "/projects"}
          title={projectSummary.description}
          className="hidden items-center gap-1.5 rounded-md border border-border bg-surface-subtle px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground md:inline-flex"
        >
          <FolderKanban className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="max-w-36 truncate">{projectSummary.label}</span>
        </Link>

        <HeaderSystemStatusPill />

        {auth.status === "authenticated" ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Sign out"
            onClick={() => void auth.signOut()}
          >
            <LogOut className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sign out</span>
          </Button>
        ) : (
          <Button
            asChild
            size="sm"
            variant="outline"
            className="hidden sm:inline-flex"
          >
            <Link href="/dashboard">Sign in</Link>
          </Button>
        )}

        <Button
          asChild
          variant="ghost"
          size="sm"
          className="hidden sm:inline-flex"
        >
          <Link href="/">
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Landing
          </Link>
        </Button>

        <ThemeToggle />
      </div>
    </header>
  );
}

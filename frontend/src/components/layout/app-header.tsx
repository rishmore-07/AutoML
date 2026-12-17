"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Menu, X } from "lucide-react";
import { SidebarNavContent } from "@/components/layout/app-sidebar";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SITE_CONFIG } from "@/config/site";

export function AppHeader() {
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen]);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:px-6">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 lg:hidden"
            aria-expanded={drawerOpen}
            aria-controls="workspace-mobile-drawer"
            aria-label="Open workspace navigation"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu className="size-4" aria-hidden="true" />
          </Button>
          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium text-foreground">Workspace</span>
            <span aria-hidden="true" className="text-muted-foreground">
              /
            </span>
            <span className="text-muted-foreground">Overview</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Badge
            variant="outline"
            className="hidden items-center gap-1.5 font-mono text-[11px] sm:inline-flex"
          >
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-warning"
            />
            {SITE_CONFIG.statusLabel}
          </Badge>
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href="/">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Landing
            </Link>
          </Button>
          <ThemeToggle />
        </div>
      </header>

      {drawerOpen ? (
        <div
          id="workspace-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation drawer"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-foreground/25 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar shadow-lg">
            <div className="flex items-center justify-end px-3 pt-2 lg:hidden">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label="Close workspace navigation"
                onClick={() => setDrawerOpen(false)}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SidebarNavContent
                currentPath="/dashboard"
                onNavigate={() => setDrawerOpen(false)}
              />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

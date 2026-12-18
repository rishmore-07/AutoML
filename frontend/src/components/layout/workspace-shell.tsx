"use client";

import { useState, type ReactNode } from "react";
import { AppHeader } from "@/components/layout/app-header";
import {
  AppSidebar,
  SidebarNavContent,
} from "@/components/layout/app-sidebar";
import { SystemStatusProvider } from "@/components/system/system-status-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DEFAULT_PROJECT_CONTEXT } from "@/lib/navigation";
import type { ProjectContextState } from "@/types/workspace";

interface WorkspaceShellProps {
  readonly children: ReactNode;
  readonly projectContext?: ProjectContextState;
}

export function WorkspaceShell({
  children,
  projectContext = DEFAULT_PROJECT_CONTEXT,
}: WorkspaceShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <TooltipProvider delayDuration={150}>
      <SystemStatusProvider>
        <div className="flex min-h-screen bg-background text-foreground">
          <AppSidebar
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((prev) => !prev)}
            projectContext={projectContext}
          />

          <div className="flex min-w-0 flex-1 flex-col">
            <AppHeader
              mobileNavOpen={mobileNavOpen}
              onOpenMobileNav={() => setMobileNavOpen(true)}
              projectContext={projectContext}
            />

            <main
              id="main-content"
              className="mx-auto w-full max-w-[var(--content-max-width)] flex-1 px-4 py-6 sm:px-6 sm:py-8"
            >
              {children}
            </main>
          </div>

          <Dialog open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <DialogContent
              id="workspace-mobile-drawer"
              className="top-0 left-0 h-full max-h-screen w-72 max-w-[85vw] translate-x-0 translate-y-0 gap-0 rounded-none border-r border-sidebar-border bg-sidebar p-0 ring-0 sm:max-w-72"
            >
              <DialogTitle className="sr-only">Workspace navigation</DialogTitle>
              <DialogDescription className="sr-only">
                Navigate between AutoML Studio workspace views.
              </DialogDescription>
              <SidebarNavContent
                onNavigate={() => setMobileNavOpen(false)}
                projectContext={projectContext}
              />
            </DialogContent>
          </Dialog>
        </div>
      </SystemStatusProvider>
    </TooltipProvider>
  );
}

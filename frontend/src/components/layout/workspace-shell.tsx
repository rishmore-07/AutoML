"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar, SidebarNavContent } from "@/components/layout/app-sidebar";
import { SystemStatusProvider } from "@/components/system/system-status-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isDemoPath, projectContextForPath } from "@/lib/navigation";
import type { ProjectContextState } from "@/types/workspace";
import { useSidebarPreference } from "@/hooks/use-sidebar-preference";
import { AuthGate } from "@/features/live/auth";
import {
  LiveProjectProvider,
  useCurrentProject,
} from "@/features/live/project-context";

interface WorkspaceShellProps {
  readonly children: ReactNode;
  readonly projectContext?: ProjectContextState;
}

export function WorkspaceShell({
  children,
  projectContext: suppliedContext,
}: WorkspaceShellProps) {
  const pathname = usePathname() || "/dashboard";
  const liveProject = useCurrentProject(pathname);
  const projectContext: ProjectContextState =
    suppliedContext ??
    (liveProject.data && liveProject.data.status === "active"
      ? {
          status: "selected",
          mode: "live",
          projectId: liveProject.data.id,
          projectName: liveProject.data.name,
        }
      : projectContextForPath(pathname));
  const demo = isDemoPath(pathname);
  const { collapsed, setCollapsed } = useSidebarPreference();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <TooltipProvider delayDuration={150}>
      <SystemStatusProvider>
        <div className="flex min-h-screen bg-background text-foreground">
          <AppSidebar
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed(!collapsed)}
            projectContext={projectContext}
          />

          <div className="flex min-w-0 flex-1 flex-col">
            <AppHeader
              mobileNavOpen={mobileNavOpen}
              onOpenMobileNav={() => setMobileNavOpen(true)}
              projectContext={projectContext}
            />

            {demo && (
              <aside
                aria-label="Demo workspace"
                className="sticky top-[var(--header-height)] z-20 flex flex-wrap items-center justify-between gap-2 border-b border-warning/35 bg-warning-muted px-4 py-2 text-xs text-foreground sm:px-6"
              >
                <span className="flex items-center gap-2 font-medium">
                  <FlaskConical
                    className="size-4 text-warning"
                    aria-hidden="true"
                  />{" "}
                  Demo workspace · Sample data
                </span>
                <Link
                  href="/projects"
                  className="font-medium underline underline-offset-4"
                >
                  Return to live workspace
                </Link>
              </aside>
            )}

            <main
              id="main-content"
              className="mx-auto min-w-0 w-full max-w-[var(--content-max-width)] flex-1 px-4 py-6 sm:px-6 sm:py-8"
            >
              <LiveProjectProvider resource={liveProject}>
                {demo ? children : <AuthGate>{children}</AuthGate>}
              </LiveProjectProvider>
            </main>
          </div>

          <Dialog open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <DialogContent
              id="workspace-mobile-drawer"
              className="top-0 left-0 h-full max-h-screen w-72 max-w-[85vw] translate-x-0 translate-y-0 gap-0 rounded-none border-r border-sidebar-border bg-sidebar p-0 ring-0 sm:max-w-72"
            >
              <DialogTitle className="sr-only">
                Workspace navigation
              </DialogTitle>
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

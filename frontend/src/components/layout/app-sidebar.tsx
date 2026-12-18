"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  Bot,
  Database,
  ExternalLink,
  FlaskConical,
  FolderKanban,
  GitBranch,
  Layers,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Settings,
} from "lucide-react";
import { AppLogo } from "@/components/shared/app-logo";
import { SidebarSystemSummary } from "@/components/system/system-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { SITE_CONFIG } from "@/config/site";
import {
  DEFAULT_PROJECT_CONTEXT,
  NAV_GROUP_LABELS,
  WORKSPACE_NAV_GROUPS,
  WORKSPACE_NAV_ITEMS,
  resolveWorkspaceNavItem,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { ProjectContextState, SidebarIconName } from "@/types/workspace";

const SIDEBAR_ICONS: Readonly<
  Record<SidebarIconName, typeof LayoutDashboard>
> = {
  "layout-dashboard": LayoutDashboard,
  "folder-kanban": FolderKanban,
  database: Database,
  "flask-conical": FlaskConical,
  layers: Layers,
  bot: Bot,
  rocket: Rocket,
  activity: Activity,
  settings: Settings,
};

interface SidebarNavContentProps {
  readonly collapsed?: boolean;
  readonly onToggleCollapse?: () => void;
  readonly onNavigate?: () => void;
  readonly projectContext?: ProjectContextState;
  readonly showCollapseControl?: boolean;
}

export function SidebarNavContent({
  collapsed = false,
  onToggleCollapse,
  onNavigate,
  projectContext = DEFAULT_PROJECT_CONTEXT,
  showCollapseControl = false,
}: SidebarNavContentProps) {
  const pathname = usePathname() || "/dashboard";

  return (
    <div className="flex h-full flex-col justify-between bg-sidebar text-sidebar-foreground">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            "flex h-14 items-center border-b border-sidebar-border",
            collapsed ? "justify-center px-2" : "justify-between px-4",
          )}
        >
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/"
                  aria-label="AutoML Studio home"
                  className="flex size-8 items-center justify-center rounded-md border border-primary/25 bg-primary/10 font-mono text-xs font-semibold text-primary"
                >
                  A
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">AutoML Studio — Landing</TooltipContent>
            </Tooltip>
          ) : (
            <AppLogo href="/" showBadge />
          )}

          {showCollapseControl && !collapsed && onToggleCollapse ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={onToggleCollapse}
                  aria-expanded={!collapsed}
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose className="size-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Collapse sidebar</TooltipContent>
            </Tooltip>
          ) : null}
        </div>

        <nav aria-label="Workspace navigation" className="space-y-4 p-2.5">
          {WORKSPACE_NAV_GROUPS.map((group) => {
            const items = WORKSPACE_NAV_ITEMS.filter(
              (entry) => entry.group === group,
            );
            return (
              <div key={group} className="space-y-1">
                {!collapsed ? (
                  <p className="px-2.5 pb-0.5 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {NAV_GROUP_LABELS[group]}
                  </p>
                ) : (
                  <div
                    aria-hidden="true"
                    className="mx-auto my-1 h-px w-6 bg-sidebar-border"
                  />
                )}

                {items.map((item) => {
                  const Icon = SIDEBAR_ICONS[item.iconName];
                  const resolved = resolveWorkspaceNavItem(
                    item,
                    pathname,
                    projectContext,
                  );

                  if (resolved.enabled && resolved.href) {
                    const linkNode = (
                      <Link
                        key={item.id}
                        href={resolved.href}
                        onClick={onNavigate}
                        aria-current={resolved.active ? "page" : undefined}
                        className={cn(
                          "flex items-center rounded-md text-sm font-medium transition-colors",
                          collapsed
                            ? "justify-center p-2"
                            : "justify-between gap-2 px-2.5 py-1.5",
                          resolved.active
                            ? "bg-sidebar-accent text-sidebar-accent-foreground"
                            : "text-sidebar-foreground/80 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={cn(
                              "size-4 shrink-0",
                              resolved.active
                                ? "text-primary"
                                : "text-muted-foreground",
                            )}
                            aria-hidden="true"
                          />
                          {!collapsed ? (
                            <span className="truncate">{item.label}</span>
                          ) : (
                            <span className="sr-only">{item.label}</span>
                          )}
                        </span>
                        {!collapsed ? (
                          <Badge
                            variant={resolved.active ? "default" : "secondary"}
                            className="font-mono text-[10px]"
                          >
                            {resolved.availabilityLabel}
                          </Badge>
                        ) : null}
                      </Link>
                    );

                    if (collapsed) {
                      return (
                        <Tooltip key={item.id}>
                          <TooltipTrigger asChild>{linkNode}</TooltipTrigger>
                          <TooltipContent side="right">
                            {item.label} ({resolved.availabilityLabel})
                          </TooltipContent>
                        </Tooltip>
                      );
                    }
                    return linkNode;
                  }

                  const disabledTooltip =
                    item.scope === "project"
                      ? `${item.label} — Requires selected project (${item.phaseLabel})`
                      : `${item.label} — Planned (${item.phaseLabel})`;

                  const disabledNode = (
                    <div
                      key={item.id}
                      aria-disabled="true"
                      tabIndex={collapsed ? 0 : undefined}
                      className={cn(
                        "flex cursor-not-allowed items-center rounded-md text-sm text-muted-foreground/70 select-none",
                        collapsed
                          ? "justify-center p-2"
                          : "justify-between gap-2 px-2.5 py-1.5",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className="size-4 shrink-0 opacity-55"
                          aria-hidden="true"
                        />
                        {!collapsed ? (
                          <span className="truncate">{item.label}</span>
                        ) : (
                          <span className="sr-only">{disabledTooltip}</span>
                        )}
                      </span>
                      {!collapsed ? (
                        <span className="shrink-0 rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {resolved.availabilityLabel}
                        </span>
                      ) : null}
                    </div>
                  );

                  return (
                    <Tooltip key={item.id}>
                      <TooltipTrigger asChild>{disabledNode}</TooltipTrigger>
                      <TooltipContent side="right">
                        {disabledTooltip}
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Bottom section: Docs, GitHub, System Status, Expand button when collapsed */}
      <div className="space-y-2 border-t border-sidebar-border p-2.5">
        <SidebarSystemSummary collapsed={collapsed} />

        <div
          className={cn(
            "flex gap-1",
            collapsed ? "flex-col items-center" : "items-center justify-between",
          )}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <a
                href={SITE_CONFIG.docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-foreground",
                  collapsed && "justify-center p-2",
                )}
              >
                <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
                {!collapsed ? <span>Docs</span> : <span className="sr-only">Documentation</span>}
                {!collapsed ? (
                  <ExternalLink className="size-2.5 opacity-70" aria-hidden="true" />
                ) : null}
              </a>
            </TooltipTrigger>
            <TooltipContent side="right">Documentation</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <a
                href={SITE_CONFIG.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-foreground",
                  collapsed && "justify-center p-2",
                )}
              >
                <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
                {!collapsed ? <span>GitHub</span> : <span className="sr-only">GitHub repository</span>}
                {!collapsed ? (
                  <ExternalLink className="size-2.5 opacity-70" aria-hidden="true" />
                ) : null}
              </a>
            </TooltipTrigger>
            <TooltipContent side="right">GitHub Repository</TooltipContent>
          </Tooltip>

          {showCollapseControl && collapsed && onToggleCollapse ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={onToggleCollapse}
                  aria-expanded={!collapsed}
                  aria-label="Expand sidebar"
                >
                  <PanelLeftOpen className="size-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Expand sidebar</TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface AppSidebarProps {
  readonly collapsed: boolean;
  readonly onToggleCollapse: () => void;
  readonly projectContext?: ProjectContextState;
}

export function AppSidebar({
  collapsed,
  onToggleCollapse,
  projectContext = DEFAULT_PROJECT_CONTEXT,
}: AppSidebarProps) {
  return (
    <aside
      aria-label="Workspace sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "hidden shrink-0 border-r border-sidebar-border bg-sidebar transition-[width] duration-150 lg:block",
        collapsed
          ? "w-[var(--sidebar-width-collapsed)]"
          : "w-[var(--sidebar-width)]",
      )}
    >
      <div className="sticky top-0 h-screen">
        <SidebarNavContent
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          projectContext={projectContext}
          showCollapseControl
        />
      </div>
    </aside>
  );
}

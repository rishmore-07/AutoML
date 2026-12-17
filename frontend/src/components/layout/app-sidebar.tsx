import Link from "next/link";
import {
  Activity,
  Bot,
  Database,
  FlaskConical,
  FolderKanban,
  Layers,
  LayoutDashboard,
  Rocket,
  Settings,
} from "lucide-react";
import { AppLogo } from "@/components/shared/app-logo";
import { Badge } from "@/components/ui/badge";
import { SIDEBAR_NAV_ITEMS } from "@/config/site";
import { cn } from "@/lib/utils";

const SIDEBAR_ICONS = {
  "layout-dashboard": LayoutDashboard,
  "folder-kanban": FolderKanban,
  database: Database,
  "flask-conical": FlaskConical,
  layers: Layers,
  bot: Bot,
  rocket: Rocket,
  activity: Activity,
  settings: Settings,
} as const;

interface SidebarNavContentProps {
  readonly currentPath?: string;
  readonly onNavigate?: () => void;
}

export function SidebarNavContent({
  currentPath = "/dashboard",
  onNavigate,
}: SidebarNavContentProps) {
  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">
          <AppLogo href="/" showBadge />
        </div>

        <nav aria-label="Workspace navigation" className="space-y-1 p-3">
          <p className="px-2.5 pb-1.5 font-mono text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
            Workspace
          </p>
          {SIDEBAR_NAV_ITEMS.map((item) => {
            const Icon = SIDEBAR_ICONS[item.iconName];
            const isActive = item.implemented && item.href === currentPath;

            if (item.implemented && item.href) {
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {item.phaseLabel}
                  </Badge>
                </Link>
              );
            }

            return (
              <div
                key={item.id}
                aria-disabled="true"
                title={`${item.label} — Planned (${item.phaseLabel})`}
                className="flex cursor-not-allowed items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm text-muted-foreground/70 select-none"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="size-4 shrink-0 opacity-60" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                <span className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  {item.phaseLabel}
                </span>
              </div>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-sidebar-border p-3">
        <div className="rounded-md border border-border bg-background/70 p-3 text-xs">
          <p className="font-medium text-foreground">Project-scoped routing</p>
          <p className="mt-1 leading-relaxed text-muted-foreground">
            Future modules mount under{" "}
            <code className="font-mono text-[11px] text-foreground">
              /projects/[projectId]/…
            </code>{" "}
            per Architecture v1.1.
          </p>
        </div>
      </div>
    </div>
  );
}

export function AppSidebar({ currentPath }: { readonly currentPath?: string }) {
  return (
    <aside
      aria-label="Workspace sidebar"
      className="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar lg:block"
    >
      <div className="sticky top-0 h-screen overflow-y-auto">
        <SidebarNavContent currentPath={currentPath} />
      </div>
    </aside>
  );
}

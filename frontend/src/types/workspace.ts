export type SemanticTone = "neutral" | "info" | "success" | "warning" | "error";

export type NavSectionGroup =
  | "workspace"
  | "machine-learning"
  | "intelligence"
  | "operations"
  | "administration";

export type NavScope = "global" | "project";

export type SidebarIconName =
  | "layout-dashboard"
  | "folder-kanban"
  | "database"
  | "flask-conical"
  | "layers"
  | "bot"
  | "rocket"
  | "activity"
  | "settings";

export type ProjectContextStatus =
  | "no-projects"
  | "none-selected"
  | "selected"
  | "forbidden"
  | "not-found";

export interface ProjectContextState {
  readonly status: ProjectContextStatus;
  readonly projectId?: string;
  readonly projectName?: string;
  readonly mode?: "demo" | "live";
}

export interface WorkspaceNavItem {
  readonly id: string;
  readonly label: string;
  readonly scope: NavScope;
  readonly group: NavSectionGroup;
  readonly href?: string;
  readonly projectSubpath?: string;
  readonly implemented: boolean;
  readonly phaseLabel: string;
  readonly iconName: SidebarIconName;
  readonly description: string;
}

export interface BreadcrumbSegment {
  readonly label: string;
  readonly href?: string;
  readonly current?: boolean;
}

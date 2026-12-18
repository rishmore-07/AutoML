import type {
  BreadcrumbSegment,
  NavSectionGroup,
  ProjectContextState,
  SemanticTone,
  WorkspaceNavItem,
} from "../types/workspace";

export const NAV_GROUP_LABELS: Readonly<Record<NavSectionGroup, string>> = {
  workspace: "Workspace",
  "machine-learning": "Machine Learning",
  intelligence: "Intelligence",
  operations: "Operations",
  administration: "Administration",
};

export const WORKSPACE_NAV_GROUPS: readonly NavSectionGroup[] = [
  "workspace",
  "machine-learning",
  "intelligence",
  "operations",
  "administration",
];

export const WORKSPACE_NAV_ITEMS: readonly WorkspaceNavItem[] = [
  {
    id: "overview",
    label: "Overview",
    scope: "global",
    group: "workspace",
    href: "/dashboard",
    implemented: true,
    phaseLabel: "Active",
    iconName: "layout-dashboard",
    description: "Workspace status, API connectivity, and entry overview.",
  },
  {
    id: "projects",
    label: "Projects",
    scope: "global",
    group: "workspace",
    href: "/projects",
    implemented: true,
    phaseLabel: "Shell",
    iconName: "folder-kanban",
    description: "Project directory and project-context lifecycle states.",
  },
  {
    id: "datasets",
    label: "Datasets",
    scope: "project",
    group: "machine-learning",
    projectSubpath: "datasets",
    implemented: false,
    phaseLabel: "Phase 2",
    iconName: "database",
    description: "CSV intake, private storage, and dataset profiling.",
  },
  {
    id: "experiments",
    label: "Experiments",
    scope: "project",
    group: "machine-learning",
    projectSubpath: "experiments",
    implemented: false,
    phaseLabel: "Phases 3–4",
    iconName: "flask-conical",
    description: "AutoML configuration, job execution, and leaderboards.",
  },
  {
    id: "models",
    label: "Model Registry",
    scope: "project",
    group: "machine-learning",
    projectSubpath: "models",
    implemented: false,
    phaseLabel: "Phase 7",
    iconName: "layers",
    description: "Versioned fitted pipelines and promotion approvals.",
  },
  {
    id: "assistant",
    label: "AI Data Scientist",
    scope: "project",
    group: "intelligence",
    projectSubpath: "assistant",
    implemented: false,
    phaseLabel: "Phase 6",
    iconName: "bot",
    description: "Grounded LangGraph workflow proposals with explicit approval.",
  },
  {
    id: "deployments",
    label: "Deployments",
    scope: "project",
    group: "operations",
    projectSubpath: "deployments",
    implemented: false,
    phaseLabel: "Phase 7",
    iconName: "rocket",
    description: "Authenticated prediction endpoints, keys, and playground.",
  },
  {
    id: "monitoring",
    label: "Monitoring",
    scope: "project",
    group: "operations",
    projectSubpath: "monitoring",
    implemented: false,
    phaseLabel: "Phase 8",
    iconName: "activity",
    description: "Service latency, error counts, and drift reporting.",
  },
  {
    id: "settings",
    label: "Settings",
    scope: "global",
    group: "administration",
    href: "/settings",
    implemented: true,
    phaseLabel: "Shell",
    iconName: "settings",
    description: "Appearance preferences and runtime configuration.",
  },
];

export const DEFAULT_PROJECT_CONTEXT: ProjectContextState = {
  status: "no-projects",
};

export interface ResolvedNavItem {
  readonly item: WorkspaceNavItem;
  readonly enabled: boolean;
  readonly href?: string;
  readonly active: boolean;
  readonly availabilityLabel: string;
}

export function isRouteActive(pathname: string, href?: string): boolean {
  if (!href) {
    return false;
  }
  if (pathname === href) {
    return true;
  }
  if (href !== "/dashboard" && pathname.startsWith(`${href}/`)) {
    return true;
  }
  return false;
}

export function resolveWorkspaceNavItem(
  item: WorkspaceNavItem,
  pathname: string,
  projectContext: ProjectContextState = DEFAULT_PROJECT_CONTEXT,
): ResolvedNavItem {
  if (item.scope === "global") {
    const enabled = item.implemented && Boolean(item.href);
    return {
      item,
      enabled,
      href: enabled ? item.href : undefined,
      active: enabled ? isRouteActive(pathname, item.href) : false,
      availabilityLabel: item.phaseLabel,
    };
  }

  const hasValidProject =
    projectContext.status === "selected" && Boolean(projectContext.projectId);
  const href =
    item.implemented && hasValidProject && item.projectSubpath
      ? `/projects/${encodeURIComponent(projectContext.projectId!)}/${item.projectSubpath}`
      : undefined;
  const enabled = Boolean(href);

  const availabilityLabel = !item.implemented
    ? item.phaseLabel
    : hasValidProject
      ? "Active"
      : "Select project";

  return {
    item,
    enabled,
    href,
    active: enabled ? isRouteActive(pathname, href) : false,
    availabilityLabel,
  };
}

export interface ProjectContextSummary {
  readonly label: string;
  readonly heading: string;
  readonly description: string;
  readonly tone: SemanticTone;
}

export function describeProjectContext(
  context: ProjectContextState,
): ProjectContextSummary {
  switch (context.status) {
    case "no-projects":
      return {
        label: "No projects yet",
        heading: "No projects exist",
        description:
          "Project creation and persistent storage activate in Phase 2. Project-scoped modules stay disabled until a project exists and is selected.",
        tone: "neutral",
      };
    case "none-selected":
      return {
        label: "No project selected",
        heading: "Select a project",
        description:
          "Choose a project from the directory to unlock project-scoped datasets, experiments, assistant conversations, models, and deployments.",
        tone: "info",
      };
    case "selected":
      return {
        label: context.projectName || context.projectId || "Selected project",
        heading: context.projectName || "Active project",
        description:
          "Project-scoped routes resolve under /projects/[projectId]/... with server-verified ownership.",
        tone: "success",
      };
    case "forbidden":
      return {
        label: "Access denied",
        heading: "Project cannot be accessed",
        description:
          "The current account does not own or have permission to open this project (HTTP 403).",
        tone: "error",
      };
    case "not-found":
      return {
        label: "Project not found",
        heading: "Project does not exist",
        description:
          "No project matches this identifier, or it has been removed (HTTP 404).",
        tone: "warning",
      };
  }
}

const ROUTE_TITLES: Readonly<Record<string, string>> = {
  dashboard: "Overview",
  projects: "Projects",
  datasets: "Datasets",
  experiments: "Experiments",
  models: "Model Registry",
  assistant: "AI Data Scientist",
  deployments: "Deployments",
  monitoring: "Monitoring",
  settings: "Settings",
};

export function buildBreadcrumbs(
  pathname: string,
  projectContext: ProjectContextState = DEFAULT_PROJECT_CONTEXT,
): readonly BreadcrumbSegment[] {
  const normalized = pathname.replace(/\/+$/, "") || "/dashboard";
  const segments = normalized.split("/").filter(Boolean);

  if (segments.length === 0 || (segments.length === 1 && segments[0] === "dashboard")) {
    return [
      { label: "Workspace", href: "/dashboard" },
      { label: "Overview", current: true },
    ];
  }

  const crumbs: BreadcrumbSegment[] = [{ label: "Workspace", href: "/dashboard" }];

  if (segments[0] === "projects") {
    if (segments.length === 1) {
      crumbs.push({ label: "Projects", current: true });
      return crumbs;
    }

    crumbs.push({ label: "Projects", href: "/projects" });
    const rawId = decodeURIComponent(segments[1]);
    const projectLabel =
      projectContext.status === "selected" && projectContext.projectName
        ? projectContext.projectName
        : `Project ${rawId}`;

    if (segments.length === 2) {
      crumbs.push({ label: projectLabel, current: true });
      return crumbs;
    }

    crumbs.push({
      label: projectLabel,
      href: `/projects/${encodeURIComponent(rawId)}`,
    });

    const sectionKey = segments[2];
    const sectionTitle = ROUTE_TITLES[sectionKey] ?? sectionKey;
    crumbs.push({ label: sectionTitle, current: true });
    return crumbs;
  }

  const topKey = segments[0];
  crumbs.push({
    label: ROUTE_TITLES[topKey] ?? topKey,
    current: true,
  });
  return crumbs;
}

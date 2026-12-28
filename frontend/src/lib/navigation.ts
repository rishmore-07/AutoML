import type {
  BreadcrumbSegment,
  NavSectionGroup,
  ProjectContextState,
  SemanticTone,
  WorkspaceNavItem,
} from "../types/workspace";
import { demoPath, demoProject } from "../features/workspace/catalog";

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
    phaseLabel: "Active",
    iconName: "folder-kanban",
    description: "Project directory and project-context lifecycle states.",
  },
  {
    id: "datasets",
    label: "Datasets",
    scope: "project",
    group: "machine-learning",
    projectSubpath: "datasets",
    implemented: true,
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
    implemented: true,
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
    implemented: true,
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
    implemented: true,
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
    implemented: true,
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
    implemented: true,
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
    phaseLabel: "Active",
    iconName: "settings",
    description: "Appearance preferences and runtime configuration.",
  },
];

export const DEFAULT_PROJECT_CONTEXT: ProjectContextState = {
  status: "no-projects",
};

export function isDemoPath(pathname: string): boolean {
  return pathname === "/demo" || pathname.startsWith("/demo/");
}

export function projectContextForPath(pathname: string): ProjectContextState {
  const match = /^\/demo\/projects\/([^/]+)(?:\/|$)/.exec(pathname);
  if (!match) return DEFAULT_PROJECT_CONTEXT;
  const project = demoProject(match[1]);
  return project ? { status: "selected", mode: "demo", projectId: project.id, projectName: project.name } : { status: "not-found" };
}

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

  const hasValidProject = projectContext.status === "selected" && projectContext.mode === "demo" && Boolean(demoProject(projectContext.projectId));
  const liveProject = projectContext.status === "selected" && projectContext.mode === "live" && ["datasets", "experiments", "assistant"].includes(item.id);
  const href =
    item.implemented && hasValidProject && item.projectSubpath
      ? demoPath(projectContext.projectId!, item.projectSubpath)
      : liveProject && projectContext.projectId ? `/projects/${encodeURIComponent(projectContext.projectId)}/${item.projectSubpath}` : undefined;
  const enabled = Boolean(href);

  const availabilityLabel = enabled ? (liveProject ? "Active" : "Demo") : item.phaseLabel;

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
          "Create a private project or explore the isolated sample workspace.",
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
        description: context.mode === "demo" ? "Sample project. Data and actions are isolated from the live workspace." : "Selected authenticated project.",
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
  new: "New experiment",
  leaderboard: "Leaderboard",
  explain: "Explainability",
  explainability: "Explainability",
  jobs: "Training jobs",
  "dataset-v1": "Dataset v1",
  "baseline-run": "Baseline experiment",
  "model-v1": "Model v1",
  "model-v2": "Model v2",
  "deployment-v2": "Deployment v2",
  "job-baseline": "Baseline job",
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

  if (segments[0] === "demo") {
    crumbs.push(segments.length === 1 ? { label: "Demo", current: true } : { label: "Demo", href: "/demo" });
    if (segments.length > 2 && segments[1] === "projects") {
      const id = segments[2];
      crumbs.push(segments.length === 3 ? { label: demoProject(id)?.name ?? "Unknown sample project", current: true } : { label: demoProject(id)?.name ?? "Unknown sample project", href: demoPath(id) });
      for (let index = 3; index < segments.length; index++) {
        const segment = segments[index];
        const current = index === segments.length - 1;
        crumbs.push({ label: ROUTE_TITLES[segment] ?? segment, ...(current ? { current: true } : { href: `/${segments.slice(0, index + 1).join("/")}` }) });
      }
    }
    return crumbs;
  }

  if (segments[0] === "projects") {
    if (segments.length === 1) {
      crumbs.push({ label: "Projects", current: true });
      return crumbs;
    }

    crumbs.push({ label: "Projects", href: "/projects" });
    let rawId: string;
    try { rawId = decodeURIComponent(segments[1]); } catch { rawId = segments[1]; }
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

    for (let index = 2; index < segments.length; index++) {
      const segment = segments[index];
      const current = index === segments.length - 1;
      const label = index === 3 && segments[2] === "datasets" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(segment) ? "Dataset details" : ROUTE_TITLES[segment] ?? segment;
      crumbs.push({ label, ...(current ? { current: true } : { href: `/${segments.slice(0, index + 1).join("/")}` }) });
    }
    return crumbs;
  }

  const topKey = segments[0];
  crumbs.push({
    label: ROUTE_TITLES[topKey] ?? topKey,
    current: true,
  });
  return crumbs;
}

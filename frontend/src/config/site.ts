export interface WorkflowStepItem {
  readonly step: string;
  readonly title: string;
  readonly description: string;
  readonly phase: string;
}

export interface FeatureItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: "implemented" | "planned";
  readonly phaseLabel: string;
  readonly iconName:
    | "database"
    | "cpu"
    | "bar-chart"
    | "sparkles"
    | "bot"
    | "activity";
}

export interface ArchitectureHighlightItem {
  readonly title: string;
  readonly summary: string;
  readonly detail: string;
}

export interface SidebarNavItem {
  readonly id: string;
  readonly label: string;
  readonly href?: string;
  readonly implemented: boolean;
  readonly phaseLabel: string;
  readonly iconName:
    | "layout-dashboard"
    | "folder-kanban"
    | "database"
    | "flask-conical"
    | "layers"
    | "bot"
    | "rocket"
    | "activity"
    | "settings";
}

export const SITE_CONFIG = {
  name: "AutoML Studio",
  tagline: "From raw data to deployable machine learning models.",
  description:
    "A resource-aware, AI-powered machine learning engineering workspace that transforms raw tabular datasets into explainable, deployable and monitored machine learning models.",
  githubUrl: "https://github.com/rishmore-07/AutoML",
  docsUrl: "https://github.com/rishmore-07/AutoML/blob/main/README.md",
  statusLabel: "Phase 2 · Private Data Workspace",
  phaseSummary:
    "The Next.js workspace, FastAPI system endpoints and PostgreSQL foundation are implemented locally. The authenticated workspace supports persistent projects, CSV ingestion and statistical profiling. Explore sample training and serving workflows in the demo.",
} as const;

export const LANDING_NAV_LINKS = [
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#workflow" },
  { label: "Architecture", href: "#architecture" },
] as const;

export const WORKFLOW_STEPS: readonly WorkflowStepItem[] = [
  {
    step: "01",
    title: "Upload dataset",
    description:
      "Stream and validate tabular CSV uploads into private object storage with strict size and schema checks.",
    phase: "Phase 2",
  },
  {
    step: "02",
    title: "Analyse and profile",
    description:
      "Inspect row counts, inferred types, missingness, duplicate estimates, and potential leakage indicators.",
    phase: "Phase 2",
  },
  {
    step: "03",
    title: "Configure experiment",
    description:
      "Confirm target column, classification or regression task, primary metric, seed, and bounded compute budget.",
    phase: "Phase 3",
  },
  {
    step: "04",
    title: "Train and compare models",
    description:
      "Run durable CPU-first pipelines in a supervised worker and rank candidates on identical validation splits.",
    phase: "Phases 3–5",
  },
  {
    step: "05",
    title: "Explain predictions",
    description:
      "Review bounded permutation importance and SHAP explanations with explicit scope and sample disclosures.",
    phase: "Phase 5",
  },
  {
    step: "06",
    title: "Deploy and monitor",
    description:
      "Promote approved fitted pipelines behind scoped API keys and track inference latency, errors, and drift.",
    phase: "Phases 7–8",
  },
];

export const FEATURE_ITEMS: readonly FeatureItem[] = [
  {
    id: "profiling",
    title: "Intelligent dataset profiling",
    description:
      "Bounded CSV validation, DuckDB/Parquet inspection, exact missingness counts, and early data-quality warnings.",
    status: "implemented",
    phaseLabel: "Implemented locally · Phase 2",
    iconName: "database",
  },
  {
    id: "resource-aware",
    title: "Resource-aware AutoML",
    description:
      "Admission control checks RAM, categorical cardinality, and wall-clock caps before training starts.",
    status: "planned",
    phaseLabel: "Planned · Phase 3",
    iconName: "cpu",
  },
  {
    id: "comparison",
    title: "Automated model comparison",
    description:
      "Leakage-safe scikit-learn pipelines evaluated on shared splits, comparing quality, fit time, and model size.",
    status: "planned",
    phaseLabel: "Planned · Phases 3–4",
    iconName: "bar-chart",
  },
  {
    id: "explainability",
    title: "Explainable AI",
    description:
      "Global permutation importance and local SHAP feature attributions computed on bounded background samples.",
    status: "planned",
    phaseLabel: "Planned · Phase 5",
    iconName: "sparkles",
  },
  {
    id: "agent",
    title: "Agentic AI Data Scientist",
    description:
      "Optional LangGraph assistant that reads real metadata via typed tools and requires persisted human approval.",
    status: "planned",
    phaseLabel: "Planned · Phase 6",
    iconName: "bot",
  },
  {
    id: "serving",
    title: "Model deployment and monitoring",
    description:
      "Versioned inference endpoints with hashed API keys, preprocessing parity checks, and Evidently drift reports.",
    status: "planned",
    phaseLabel: "Planned · Phases 7–8",
    iconName: "activity",
  },
];

export const ARCHITECTURE_HIGHLIGHTS: readonly ArchitectureHighlightItem[] = [
  {
    title: "CPU-first machine learning",
    summary: "Built for zero mandatory paid GPUs or runtime subscriptions.",
    detail:
      "Deterministic scikit-learn pipelines, bounded tree ensembles, and Parquet ingestion sized for predictable CPU containers.",
  },
  {
    title: "Resource-aware training",
    summary: "PostgreSQL durable queue with strict slot and process limits.",
    detail:
      "One global training slot initially, lease heartbeats, attempt-token fencing, and hard process-tree timeouts.",
  },
  {
    title: "Reproducible experiments",
    summary: "Split indices, dataset checksums, and full pipelines persisted.",
    detail:
      "Preprocessing fits strictly inside training folds; the untouched test set is evaluated once on the frozen winner.",
  },
  {
    title: "Human-controlled AI actions",
    summary: "Core AutoML remains 100% usable without an LLM.",
    detail:
      "Assistant proposals bind exact configuration digests and require explicit owner approval before enqueueing or promoting.",
  },
  {
    title: "Portable deployment",
    summary: "Dual-architecture Linux containers targeting Oracle Cloud ARM64.",
    detail:
      "Modular FastAPI API and supervised worker roles designed to run locally via Docker Compose or on OCI Always Free A1 Flex.",
  },
];

export const SIDEBAR_NAV_ITEMS: readonly SidebarNavItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/dashboard",
    implemented: true,
    phaseLabel: "Active",
    iconName: "layout-dashboard",
  },
  {
    id: "projects",
    label: "Projects",
    implemented: false,
    phaseLabel: "Phase 2",
    iconName: "folder-kanban",
  },
  {
    id: "datasets",
    label: "Datasets",
    implemented: false,
    phaseLabel: "Phase 2",
    iconName: "database",
  },
  {
    id: "experiments",
    label: "Experiments",
    implemented: false,
    phaseLabel: "Phases 3–4",
    iconName: "flask-conical",
  },
  {
    id: "models",
    label: "Model Registry",
    implemented: false,
    phaseLabel: "Phase 7",
    iconName: "layers",
  },
  {
    id: "assistant",
    label: "AI Data Scientist",
    implemented: false,
    phaseLabel: "Phase 6",
    iconName: "bot",
  },
  {
    id: "deployments",
    label: "Deployments",
    implemented: false,
    phaseLabel: "Phase 7",
    iconName: "rocket",
  },
  {
    id: "monitoring",
    label: "Monitoring",
    implemented: false,
    phaseLabel: "Phase 8",
    iconName: "activity",
  },
  {
    id: "settings",
    label: "Settings",
    implemented: false,
    phaseLabel: "Phase 9",
    iconName: "settings",
  },
];

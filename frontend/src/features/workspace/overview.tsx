import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bot,
  Database,
  FlaskConical,
  FolderKanban,
  Layers,
  Rocket,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SystemStatus } from "@/components/system/system-status";
import { ProjectForm } from "./projects";
import type { DemoWorkspaceData } from "./contracts";
import { DemoHeader, DemoLink, Panel, Stats } from "./ui";
import { demoPath } from "./catalog";

const MODULES = [
  {
    title: "Datasets",
    path: "datasets",
    description: "Inspect file versions, sample profiles and quality warnings.",
    icon: Database,
  },
  {
    title: "Experiments",
    path: "experiments",
    description: "Configure evaluation and review training states.",
    icon: FlaskConical,
  },
  {
    title: "Model Registry",
    path: "models",
    description: "Compare model versions and inspect explanations.",
    icon: Layers,
  },
  {
    title: "AI Data Scientist",
    path: "assistant",
    description: "Review sample analysis and approval proposals.",
    icon: Bot,
  },
  {
    title: "Deployments",
    path: "deployments",
    description: "Inspect a model endpoint and prediction request schema.",
    icon: Rocket,
  },
  {
    title: "Monitoring",
    path: "monitoring",
    description: "Explore prediction volume, latency and drift.",
    icon: Activity,
  },
] as const;

export function LiveDashboard() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Workspace Overview"
        description="Manage project-scoped datasets, experiments, models and deployments."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/projects">Projects</Link>
            </Button>
            <ProjectForm />
          </>
        }
      />
      <section className="rounded-lg border border-primary/25 bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-primary">
              Explore AutoML Studio
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight">
              Start with a guided sample project
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Inspect the complete ML lifecycle with isolated classification and
              regression fixtures while the live project and training APIs are
              being implemented.
            </p>
          </div>
          <Button asChild>
            <Link href="/demo">
              Open demo workspace{" "}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </section>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Panel
            title="Projects"
            action={
              <Button asChild size="sm" variant="outline">
                <Link href="/projects">View projects</Link>
              </Button>
            }
          >
            <EmptyState
              icon={<FolderKanban className="size-5" />}
              title="No projects available yet"
              description="Project creation and dataset uploads will be available after project storage and access are implemented."
            />
          </Panel>
          <Panel
            title="Recent activity"
            description="Events from your real project history will appear here."
          >
            <p className="text-sm text-muted-foreground">
              No project activity recorded.
            </p>
          </Panel>
        </div>
        <Panel title="Getting started">
          <ol className="space-y-4">
            {[
              {
                icon: ShieldCheck,
                title: "Check system status",
                detail: "Confirm the live API and database below.",
              },
              {
                icon: FolderKanban,
                title: "Explore a sample project",
                detail: "Review the UI using clearly marked data.",
              },
              {
                icon: Database,
                title: "Connect real data",
                detail: "Available after Phase 2 identity and intake APIs.",
              },
            ].map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span className="rounded-md border border-border bg-muted/50 p-2">
                  <step.icon
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                </span>
                <div>
                  <p className="text-sm font-medium">
                    {i + 1}. {step.title}
                  </p>
                  <p className="text-xs text-muted-foreground">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
      <section aria-label="Workspace runtime status">
        <SystemStatus />
      </section>
    </div>
  );
}

export function DemoOverview({ data }: { data: DemoWorkspaceData }) {
  const { project, datasets, experiment, models, deployments } = data;
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title={project.name}
        description={project.description}
        actions={
          <DemoLink projectId={project.id} section="experiments/new" primary>
            Configure experiment
          </DemoLink>
        }
      />
      <Stats
        items={[
          {
            label: "Datasets",
            value: datasets.length,
            detail: "Versioned sample",
          },
          { label: "Experiments", value: 1, detail: "Sample result" },
          {
            label: "Model versions",
            value: models.length,
            detail: "Illustrative registry",
          },
          {
            label: "Deployments",
            value: deployments.length,
            detail: "Sample endpoint",
          },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel
          title="Project workflow"
          description="Choose any module to inspect the sample lifecycle."
        >
          <div className="divide-y divide-border">
            {MODULES.map((module) => (
              <Link
                key={module.path}
                href={demoPath(project.id, module.path)}
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0 hover:text-primary"
              >
                <span className="rounded-md border border-border bg-muted/60 p-2">
                  <module.icon
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    {module.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {module.description}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </Panel>
        <div className="min-w-0 space-y-4">
          <Panel title="Project details">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <dt className="text-muted-foreground">Task</dt>
              <dd className="capitalize">{project.task}</dd>
              <dt className="text-muted-foreground">Created</dt>
              <dd>{project.createdAt}</dd>
              <dt className="text-muted-foreground">Updated</dt>
              <dd>{project.updatedAt}</dd>
              <dt className="text-muted-foreground">Storage</dt>
              <dd>Sample fixtures</dd>
            </dl>
            <DemoLink projectId={project.id} section="settings">
              Project settings
            </DemoLink>
          </Panel>
          <Panel title="Recent sample activity">
            <div className="space-y-3 text-sm">
              <div>
                <StatusIndicator
                  tone="success"
                  label="Profile available"
                  compact
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {datasets[0].name} · {datasets[0].version}
                </p>
              </div>
              <div>
                <StatusIndicator
                  tone="success"
                  label="Sample experiment completed"
                  compact
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {experiment.config.name}
                </p>
              </div>
              <div>
                <StatusIndicator
                  tone="info"
                  label="Model version registered"
                  compact
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {models[0].name} · {models[0].version}
                </p>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

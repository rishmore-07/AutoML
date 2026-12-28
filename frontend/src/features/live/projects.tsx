"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { ArrowRight, Database, FolderKanban, Plus, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { SystemStatus } from "@/components/system/system-status";
import {
  ErrorList,
  Field,
  NativeSelect,
  Notice,
  Panel,
  DataTable,
} from "@/features/workspace/ui";
import { validateProject } from "@/features/workspace/validation";
import { errorMessage, useAuth } from "./auth";
import {
  isDeleted,
  isProject,
  isProjectPage,
  pathProject,
  type LiveProject,
} from "./contracts";
import { useResource } from "./use-resource";
import { useLiveProject } from "./project-context";
import { LiveAssistant } from "./assistant";
import { LiveDatasets, LiveDatasetDetail } from "./datasets";
import { LiveExperiments, LiveExperimentDetail, LiveExplanations } from "./experiments";

export function LiveProjectForm({
  initial,
  onSaved,
}: {
  initial?: LiveProject;
  onSaved: (project: LiveProject) => void;
}) {
  const { api } = useAuth();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const validation = validateProject(name, description);
    setErrors(validation);
    if (validation.length) return;
    setBusy(true);
    try {
      const result = await api(
        initial ? pathProject(initial.id) : "/api/v1/projects",
        isProject,
        {
          method: initial ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim(),
          }),
        },
      );
      setOpen(false);
      onSaved(result);
      if (!initial) {
        setName("");
        setDescription("");
      }
    } catch (error) {
      setErrors([errorMessage(error)]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={initial ? "outline" : "default"}>
          {!initial && <Plus className="size-4" aria-hidden="true" />}
          {initial ? "Edit project" : "Create project"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>
          {initial ? "Edit project" : "Create private project"}
        </DialogTitle>
        <DialogDescription>
          Project information is stored for your verified account.
        </DialogDescription>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field id={`${formId}-name`} label="Project name">
            <Input
              id={`${formId}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
            />
          </Field>
          <Field id={`${formId}-description`} label="Description">
            <textarea
              id={`${formId}-description`}
              className="min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
            />
          </Field>
          <ErrorList errors={errors} />
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : initial ? "Save changes" : "Create project"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LoadError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="space-y-3">
      <ErrorList errors={[errorMessage(error)]} />
      <Button variant="outline" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}

export function ConfirmDelete({
  label,
  description,
  onDelete,
}: {
  label: string;
  description: string;
  onDelete: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setError("");
    setBusy(true);
    try {
      await onDelete();
      setOpen(false);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-destructive">
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{label}?</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <ErrorList errors={error ? [error] : []} />
        <div className="flex gap-2">
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => void confirm()}
          >
            {busy ? "Deleting…" : "Confirm deletion"}
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function LiveProjectDirectory() {
  const formId = useId();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [offset, setOffset] = useState(0);
  const resource = useResource(
    `/api/v1/projects?${new URLSearchParams({ search, sort, offset: String(offset), limit: "20" })}`,
    isProjectPage,
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Create and manage the private projects belonging to your account."
        actions={
          <LiveProjectForm
            onSaved={() => {
              setOffset(0);
              resource.refresh();
            }}
          />
        }
      />
      <Panel
        title="Your projects"
        description={
          resource.data
            ? `${resource.data.total} projects`
            : "Persistent workspace projects"
        }
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-40 flex-1">
            <Field id={`${formId}-search`} label="Search projects">
              <Input
                id={`${formId}-search`}
                placeholder="Find by name"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setOffset(0);
                }}
              />
            </Field>
          </div>
          <Field id={`${formId}-sort`} label="Sort">
            <NativeSelect
              id={`${formId}-sort`}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setOffset(0);
              }}
            >
              <option value="recent">Newest first</option>
              <option value="name">Name</option>
            </NativeSelect>
          </Field>
        </div>
        {resource.loading && <p role="status">Loading projects…</p>}
        {resource.error != null && (
          <LoadError error={resource.error} retry={resource.refresh} />
        )}
        {resource.data &&
          (resource.data.items.length ? (
            <DataTable
              rows={resource.data.items}
              rowKey={(p) => p.id}
              caption="Your projects"
              columns={[
                {
                  label: "Project",
                  cell: (p) => (
                    <Link
                      className="font-medium text-primary hover:underline break-words"
                      href={`/projects/${p.id}`}
                    >
                      {p.name}
                    </Link>
                  ),
                },
                { label: "Description", cell: (p) => p.description || "—" },
                { label: "Status", cell: (p) => p.status },
                {
                  label: "Created",
                  cell: (p) => new Date(p.created_at).toLocaleDateString(),
                },
                {
                  label: "Open",
                  cell: (p) => (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/projects/${p.id}`}>Open</Link>
                    </Button>
                  ),
                },
              ]}
            />
          ) : (
            <EmptyState
              icon={<FolderKanban className="size-5" />}
              title="No project records stored"
              description="Create a project to begin uploading private datasets."
            />
          ))}
        {resource.data && resource.data.total > 20 && (
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => setOffset(Math.max(0, offset - 20))}
            >
              Previous
            </Button>
            <span className="text-xs">
              {offset + 1}–{Math.min(offset + 20, resource.data.total)} of{" "}
              {resource.data.total}
            </span>
            <Button
              variant="outline"
              disabled={offset + 20 >= resource.data.total}
              onClick={() => setOffset(offset + 20)}
            >
              Next
            </Button>
          </div>
        )}
      </Panel>
      <Button asChild variant="outline">
        <Link href="/demo">Explore sample projects</Link>
      </Button>
    </div>
  );
}

export function AuthenticatedDashboard() {
  const router = useRouter();
  const projects = useResource("/api/v1/projects?limit=5", isProjectPage);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Workspace Overview"
        description="Manage your private projects and dataset workflows."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/projects">Projects</Link>
            </Button>
            <LiveProjectForm
              onSaved={(p) => router.push(`/projects/${p.id}`)}
            />
          </>
        }
      />
      <section className="rounded-lg border border-primary/25 bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">
              Explore or start your workflow
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Create a private project and profile actual CSV data, or review
              the isolated sample workspace.
            </p>
          </div>
          <Button asChild>
            <Link href="/demo">
              Open demo workspace <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Projects"
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/projects">View projects</Link>
            </Button>
          }
        >
          {projects.loading && <p role="status">Loading projects…</p>}
          {projects.error != null && (
            <LoadError error={projects.error} retry={projects.refresh} />
          )}
          {projects.data &&
            (projects.data.items.length ? (
              <ul className="divide-y">
                {projects.data.items.map((p) => (
                  <li className="py-3" key={p.id}>
                    <Link
                      href={`/projects/${p.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {p.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {p.description || "Private project"}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={<FolderKanban className="size-5" />}
                title="No projects available yet"
                description="Create a project and upload your first dataset."
              />
            ))}
        </Panel>
        <Panel title="Getting started">
          <ol className="space-y-3 text-sm">
            <li>1. Create a project for your analysis.</li>
            <li>2. Upload and validate a UTF-8 CSV.</li>
            <li>3. Generate a stored profile and confirm the target.</li>
            <li>4. Configure and run a resource-bounded experiment.</li>
          </ol>
        </Panel>
      </div>
      <section id="system-status" aria-label="Live system information">
        <SystemStatus />
      </section>
    </div>
  );
}

export function LiveProjectView({
  projectId,
  section,
}: {
  projectId: string;
  section: string[];
}) {
  const { api } = useAuth();
  const router = useRouter();
  const project = useLiveProject();
  if (project.loading) return <p role="status">Loading project…</p>;
  if (project.error || !project.data || project.data.id !== projectId)
    return (
      <div className="space-y-4">
        <PageHeader
          title="Project unavailable"
          description="This project could not be loaded."
        />
        <EmptyState
          icon={<Lock className="size-5" />}
          title="Project data unavailable"
          description="The project could not be retrieved for this account."
          actions={
            <Button asChild>
              <Link href="/projects">Back to projects</Link>
            </Button>
          }
        />
        {project.error != null && (
          <LoadError error={project.error} retry={project.refresh} />
        )}
      </div>
    );
  const p = project.data;
  const [module, datasetId] = section;
  if (p.status === "active" && module === "assistant")
    return <LiveAssistant project={p} key={p.id} />;
  if (p.status === "active" && module === "datasets")
    return datasetId ? (
      <LiveDatasetDetail project={p} datasetId={datasetId} />
    ) : (
      <LiveDatasets project={p} />
    );
  if (p.status === "active" && module === "experiments")
    return datasetId ? (
      <LiveExperimentDetail project={p} experimentId={datasetId} />
    ) : (
      <LiveExperiments project={p} />
    );
  if (p.status === "active" && module === "explainability")
    return <LiveExplanations project={p} />;
  if (module && module !== "settings")
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow={p.name}
          title={module.charAt(0).toUpperCase() + module.slice(1)}
          description="Project-scoped functionality."
        />
        <EmptyState
          icon={<Lock className="size-5" />}
          title="This module is awaiting backend integration"
          description="Private datasets and profile results are available now. The sample workspace demonstrates later ML features."
          actions={
            <Button asChild>
              <Link href={`/projects/${p.id}/datasets`}>Open datasets</Link>
            </Button>
          }
        />
      </div>
    );
  const remove = async () => {
    await api(pathProject(p.id), isDeleted, {
      method: "DELETE",
      timeoutMs: 60_000,
    });
    router.push("/projects");
  };
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Private project"
        title={module === "settings" ? "Project settings" : p.name}
        description={p.description || "Authenticated project workspace."}
        actions={
          <>
            <LiveProjectForm
              key={p.updated_at}
              initial={p}
              onSaved={project.refresh}
            />
            <ConfirmDelete
              label={
                p.status === "deleting"
                  ? "Retry project deletion"
                  : "Delete project"
              }
              description="Remove its experiments first. Deleting this project removes its private datasets, stored profiles and artifacts."
              onDelete={remove}
            />
          </>
        }
      />
      {p.status === "deleting" ? (
        <Notice tone="warning">
          Private storage cleanup is pending. Retry project deletion to finish
          it.
        </Notice>
      ) : (
        <Panel title="Data workflow">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Database className="size-6 text-primary" />
              <div>
                <h2 className="font-semibold">Datasets</h2>
                <p className="text-sm text-muted-foreground">
                  Upload, validate, profile and select a target for your
                  project.
                </p>
              </div>
            </div>
            <Button asChild>
              <Link href={`/projects/${p.id}/datasets`}>Open datasets</Link>
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div>
              <h2 className="font-semibold">Experiments</h2>
              <p className="text-sm text-muted-foreground">
                Configure, train and compare models on a validated dataset.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href={`/projects/${p.id}/experiments`}>
                Open experiments
              </Link>
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div>
              <h2 className="font-semibold">Explainability</h2>
              <p className="text-sm text-muted-foreground">Inspect global and individual explanations for completed model versions.</p>
            </div>
            <Button asChild variant="outline"><Link href={`/projects/${p.id}/explainability`}>Open explainability</Link></Button>
          </div>
        </Panel>
      )}
      <Panel title="Project information">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <dt className="text-muted-foreground">Created</dt>
          <dd>{new Date(p.created_at).toLocaleString()}</dd>
          <dt className="text-muted-foreground">Updated</dt>
          <dd>{new Date(p.updated_at).toLocaleString()}</dd>
          <dt className="text-muted-foreground">Status</dt>
          <dd>{p.status}</dd>
          <dt className="text-muted-foreground">Project settings</dt>
          <dd>
            <Link
              className="text-primary underline"
              href={`/projects/${p.id}/settings`}
            >
              Manage settings
            </Link>
          </dd>
        </dl>
      </Panel>
    </div>
  );
}

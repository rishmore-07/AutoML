"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowRight, Database, FolderKanban, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { demoPath } from "./catalog";
import type { Project, Task } from "./contracts";
import { Field, NativeSelect, ErrorList, Panel, Notice } from "./ui";
import { validateProject } from "./validation";

export function ProjectForm({
  demo = false,
  initial,
}: {
  demo?: boolean;
  initial?: Project;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [task, setTask] = useState<Task>(initial?.task ?? "classification");
  const [errors, setErrors] = useState<string[]>([]);
  const [reviewed, setReviewed] = useState(false);
  function review(event: FormEvent) {
    event.preventDefault();
    const next = validateProject(name, description);
    setErrors(next);
    setReviewed(next.length === 0);
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden="true" />{" "}
          {initial
            ? "Review settings changes"
            : demo
              ? "Preview sample project"
              : "Project creation form"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogTitle>
          {initial
            ? "Sample project settings draft"
            : demo
              ? "Sample project draft"
              : "Project creation preview"}
        </DialogTitle>
        <DialogDescription>
          Validate a project draft locally. Project storage and account
          ownership become available in Phase 2.
        </DialogDescription>
        <form onSubmit={review} className="space-y-4" noValidate>
          <Field id="project-name" label="Project name">
            <Input
              id="project-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setReviewed(false);
              }}
              maxLength={80}
              required
              placeholder="e.g. Retention analysis"
            />
          </Field>
          <Field id="project-description" label="Description">
            <textarea
              id="project-description"
              className="min-h-20 w-full rounded-md border border-input bg-background p-2 text-sm"
              value={description}
              maxLength={500}
              onChange={(event) => {
                setDescription(event.target.value);
                setReviewed(false);
              }}
            />
          </Field>
          <Field id="project-task" label="Task">
            <NativeSelect
              id="project-task"
              value={task}
              onChange={(event) => {
                setTask(event.target.value as Task);
                setReviewed(false);
              }}
            >
              <option value="classification">Classification</option>
              <option value="regression">Regression</option>
            </NativeSelect>
          </Field>
          <ErrorList errors={errors} />
          {reviewed && (
            <Notice>
              <div role="status">
                Draft validated for <strong>{name.trim()}</strong> ({task}). No
                project was created or saved.
              </div>
            </Notice>
          )}
          <Button type="submit">Validate draft</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ProjectDirectory({
  projects,
  demo,
}: {
  projects: readonly Project[];
  demo: boolean;
}) {
  const [search, setSearch] = useState("");
  const [task, setTask] = useState("all");
  const [sort, setSort] = useState("recent");
  const filtered = projects
    .filter(
      (project) =>
        (task === "all" || project.task === task) &&
        `${project.name} ${project.description}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : b.updatedAt.localeCompare(a.updatedAt),
    );
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={demo ? "Demo workspace" : "Workspace"}
        title={demo ? "Sample projects" : "Projects"}
        description={
          demo
            ? "Explore two deterministic projects covering classification and regression."
            : "Manage project-scoped datasets, experiments, models and deployments when project APIs become available."
        }
        actions={<ProjectForm demo={demo} />}
      />
      {!demo && (
        <Notice>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>Explore the complete interface with isolated sample data.</p>
            <Button asChild size="sm">
              <Link href="/demo">
                Open demo workspace{" "}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </Notice>
      )}
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3">
        <div className="min-w-0 flex-1 basis-56">
          <Field id="project-search" label="Search projects">
            <div className="relative">
              <Search
                className="absolute top-2.5 left-2.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                className="pl-9"
                id="project-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name"
              />
            </div>
          </Field>
        </div>
        <div className="min-w-32 flex-1 sm:flex-initial">
          <Field id="task-filter" label="Task">
            <NativeSelect
              id="task-filter"
              value={task}
              onChange={(event) => setTask(event.target.value)}
            >
              <option value="all">All tasks</option>
              <option value="classification">Classification</option>
              <option value="regression">Regression</option>
            </NativeSelect>
          </Field>
        </div>
        <div className="min-w-32 flex-1 sm:flex-initial">
          <Field id="project-sort" label="Sort">
            <NativeSelect
              id="project-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="recent">Recently updated</option>
              <option value="name">Name A–Z</option>
            </NativeSelect>
          </Field>
        </div>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {filtered.length} {demo ? "sample " : ""}project
        {filtered.length === 1 ? "" : "s"}
      </p>
      {filtered.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="size-5" />}
          title={
            demo ? "No matching sample projects" : "No project records stored"
          }
          description={
            demo
              ? "Try a different search or task filter."
              : "Project creation is unavailable until account and database integration are implemented."
          }
          actions={
            demo ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setTask("all");
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Button asChild variant="outline">
                <Link href="/demo">Browse sample projects</Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((project) => (
            <article
              key={project.id}
              className="flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-card p-5"
            >
              <div className="flex items-start gap-3">
                <div className="rounded-md border border-primary/20 bg-primary/10 p-2.5 text-primary">
                  <Database className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold">
                    <Link
                      className="hover:underline"
                      href={demoPath(project.id)}
                    >
                      {project.name}
                    </Link>
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {project.description}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <StatusIndicator
                  label={
                    project.task === "classification"
                      ? "Classification"
                      : "Regression"
                  }
                  tone="info"
                  compact
                />
                <span className="text-xs text-muted-foreground">
                  Updated {project.updatedAt}
                </span>
                <Button asChild variant="outline" size="sm">
                  <Link href={demoPath(project.id)}>
                    Open sample project{" "}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
      {!demo && (
        <Panel
          title="Project access"
          description="Project contexts will be resolved using authenticated membership."
        >
          <p className="text-sm text-muted-foreground">
            No account is connected. Real project records, dataset uploads and
            experiment history require server-side ownership checks.
          </p>
        </Panel>
      )}
    </div>
  );
}

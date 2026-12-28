import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_PROJECT_CONTEXT,
  WORKSPACE_NAV_GROUPS,
  WORKSPACE_NAV_ITEMS,
  buildBreadcrumbs,
  describeProjectContext,
  resolveWorkspaceNavItem,
} from "../src/lib/navigation";
import type { ProjectContextState } from "../src/types/workspace";

test("defines unique workspace navigation items across all expected groups", () => {
  assert.deepEqual(WORKSPACE_NAV_GROUPS, [
    "workspace",
    "machine-learning",
    "intelligence",
    "operations",
    "administration",
  ]);
  const ids = WORKSPACE_NAV_ITEMS.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, [
    "overview",
    "projects",
    "datasets",
    "experiments",
    "models",
    "assistant",
    "deployments",
    "monitoring",
    "settings",
  ]);
});

test("resolves global routes as enabled and tracks active state accurately", () => {
  const overview = WORKSPACE_NAV_ITEMS.find((item) => item.id === "overview")!;
  const projects = WORKSPACE_NAV_ITEMS.find((item) => item.id === "projects")!;
  const settings = WORKSPACE_NAV_ITEMS.find((item) => item.id === "settings")!;

  const onDashboard = resolveWorkspaceNavItem(overview, "/dashboard", DEFAULT_PROJECT_CONTEXT);
  assert.equal(onDashboard.enabled, true);
  assert.equal(onDashboard.href, "/dashboard");
  assert.equal(onDashboard.active, true);

  const projectsOnDashboard = resolveWorkspaceNavItem(projects, "/dashboard", DEFAULT_PROJECT_CONTEXT);
  assert.equal(projectsOnDashboard.enabled, true);
  assert.equal(projectsOnDashboard.href, "/projects");
  assert.equal(projectsOnDashboard.active, false);

  const settingsOnSettings = resolveWorkspaceNavItem(settings, "/settings", DEFAULT_PROJECT_CONTEXT);
  assert.equal(settingsOnSettings.enabled, true);
  assert.equal(settingsOnSettings.active, true);
});

test("keeps project-scoped routes disabled when no project is selected or accessible", () => {
  const datasets = WORKSPACE_NAV_ITEMS.find((item) => item.id === "datasets")!;
  const contexts: ProjectContextState[] = [
    { status: "no-projects" },
    { status: "none-selected" },
    { status: "forbidden" },
    { status: "not-found" },
    { status: "selected", projectId: "proj-1", projectName: "Churn" },
  ];

  for (const ctx of contexts) {
    const resolved = resolveWorkspaceNavItem(datasets, "/dashboard", ctx);
    assert.equal(resolved.enabled, false);
    assert.equal(resolved.href, undefined);
    assert.equal(resolved.active, false);
  }
});

test("verified live project context enables implemented dataset and experiment modules", () => {
  const ctx: ProjectContextState = { status: "selected", mode: "live", projectId: "1234", projectName: "Private project" };
  const datasets = WORKSPACE_NAV_ITEMS.find(item => item.id === "datasets")!;
  const experiments = WORKSPACE_NAV_ITEMS.find(item => item.id === "experiments")!;
  const assistant = WORKSPACE_NAV_ITEMS.find(item => item.id === "assistant")!;
  assert.equal(resolveWorkspaceNavItem(assistant, "/projects/1234", ctx).href, "/projects/1234/assistant");
  const resolved = resolveWorkspaceNavItem(datasets, "/projects/1234/datasets", ctx);
  assert.equal(resolved.href, "/projects/1234/datasets");
  assert.equal(resolved.active, true);
  assert.equal(resolved.availabilityLabel, "Active");
  assert.equal(resolveWorkspaceNavItem(experiments, "/projects/1234", ctx).href, "/projects/1234/experiments");
  assert.deepEqual(buildBreadcrumbs("/projects/1234/datasets/8035bbaa-019f-4fca-a1eb-b44a9833d580", ctx).at(-1), { label: "Dataset details", current: true });
});

test("builds accurate breadcrumbs for global and project-scoped paths", () => {
  assert.deepEqual(buildBreadcrumbs("/dashboard"), [
    { label: "Workspace", href: "/dashboard" },
    { label: "Overview", current: true },
  ]);

  assert.deepEqual(buildBreadcrumbs("/projects"), [
    { label: "Workspace", href: "/dashboard" },
    { label: "Projects", current: true },
  ]);

  assert.deepEqual(buildBreadcrumbs("/settings"), [
    { label: "Workspace", href: "/dashboard" },
    { label: "Settings", current: true },
  ]);

  assert.deepEqual(
    buildBreadcrumbs("/projects/demo-1/experiments", {
      status: "selected",
      projectId: "demo-1",
      projectName: "Customer Churn",
    }),
    [
      { label: "Workspace", href: "/dashboard" },
      { label: "Projects", href: "/projects" },
      { label: "Customer Churn", href: "/projects/demo-1" },
      { label: "Experiments", current: true },
    ],
  );
});

test("describes all five project context states honestly with semantic tones", () => {
  assert.equal(describeProjectContext({ status: "no-projects" }).tone, "neutral");
  assert.equal(describeProjectContext({ status: "none-selected" }).tone, "info");
  assert.equal(
    describeProjectContext({ status: "selected", projectId: "1", projectName: "Churn" }).tone,
    "success",
  );
  assert.equal(describeProjectContext({ status: "forbidden" }).tone, "error");
  assert.equal(describeProjectContext({ status: "not-found" }).tone, "warning");
});

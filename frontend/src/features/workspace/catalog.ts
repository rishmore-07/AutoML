import type { Project } from "./contracts";

export const DEMO_PROJECTS = [
  {
    id: "customer-churn",
    name: "Customer churn",
    description:
      "Compare classifiers for subscription retention and inspect why customers may leave.",
    task: "classification",
    createdAt: "2026-12-01",
    updatedAt: "2026-12-18",
  },
  {
    id: "housing-prices",
    name: "Housing prices",
    description:
      "Compare regression models for property valuation with residual and error analysis.",
    task: "regression",
    createdAt: "2026-12-04",
    updatedAt: "2026-12-16",
  },
] as const satisfies readonly Project[];

export function demoProject(id: string | undefined): Project | undefined {
  return DEMO_PROJECTS.find((project) => project.id === id);
}

export function demoPath(projectId: string, section = ""): string {
  return `/demo/projects/${encodeURIComponent(projectId)}${section ? `/${section}` : ""}`;
}

import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDemoWorkspace } from "@/features/workspace/fixtures";
import { DemoRouteContent } from "@/features/workspace/route-content";
import { Skeleton } from "@/components/ui/skeleton";
import { DEMO_PROJECTS } from "@/features/workspace/catalog";

type Params = Promise<{ projectId: string; section?: string[] }>;

export function generateStaticParams() {
  const sections = [
    [],
    ["datasets"],
    ["datasets", "dataset-v1"],
    ["experiments"],
    ["experiments", "new"],
    ["experiments", "baseline-run"],
    ["experiments", "baseline-run", "leaderboard"],
    ["jobs", "job-baseline"],
    ["models"],
    ["models", "model-v1"],
    ["models", "model-v2"],
    ["models", "model-v1", "explain"],
    ["models", "model-v2", "explain"],
    ["assistant"],
    ["deployments"],
    ["deployments", "deployment-v2"],
    ["monitoring"],
    ["settings"],
  ];
  return DEMO_PROJECTS.flatMap(({ id }) =>
    sections.map((section) => ({ projectId: id, section })),
  );
}

async function Content({ params }: { params: Params }) {
  const { projectId, section } = await params;
  const data = getDemoWorkspace(projectId);
  if (!data) notFound();
  return <DemoRouteContent data={data} section={section ?? []} />;
}

export default function DemoProjectPage({ params }: { params: Params }) {
  return (
    <Suspense
      fallback={
        <div aria-label="Loading sample project" className="space-y-4">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <Content params={params} />
    </Suspense>
  );
}

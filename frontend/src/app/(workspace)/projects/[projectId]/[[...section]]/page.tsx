import { Suspense } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const sections: Record<string, string> = {
  datasets: "Datasets",
  experiments: "Experiments",
  jobs: "Training jobs",
  models: "Model Registry",
  assistant: "AI Data Scientist",
  deployments: "Deployments",
  monitoring: "Monitoring",
  settings: "Project settings",
};
type Params = Promise<{ projectId: string; section?: string[] }>;

async function Content({ params }: { params: Params }) {
  const { section } = await params;
  const title = section?.[0]
    ? (sections[section[0]] ?? "Project view")
    : "Project overview";
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Live workspace"
        title={title}
        description="Real project data requires authenticated project ownership."
      />
      <EmptyState
        icon={<Lock className="size-5" />}
        title="Project data unavailable"
        description="Project persistence and authentication are planned for Phase 2. No sample data is loaded in live project routes."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/projects">Back to projects</Link>
            </Button>
            <Button asChild>
              <Link href="/demo">Explore sample projects</Link>
            </Button>
          </>
        }
      />
    </div>
  );
}

export default function LiveProjectPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-48 w-full" />}>
      <Content params={params} />
    </Suspense>
  );
}

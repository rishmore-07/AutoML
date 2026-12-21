import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { LiveProjectView } from "@/features/live/projects";

type Params = Promise<{ projectId: string; section?: string[] }>;
async function Content({ params }: { params: Params }) {
  const { projectId, section } = await params;
  return <LiveProjectView projectId={projectId} section={section ?? []} />;
}
export default function LiveProjectPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-48 w-full" />}>
      <Content params={params} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FolderKanban, Plus } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DEFAULT_PROJECT_CONTEXT,
  describeProjectContext,
} from "@/lib/navigation";
import type { ProjectContextState } from "@/types/workspace";

export const metadata: Metadata = {
  title: "Projects",
  description:
    "AutoML Studio project directory and project-context navigation lifecycle.",
};

const PROJECT_CONTEXT_STATES: readonly ProjectContextState[] = [
  { status: "no-projects" },
  { status: "none-selected" },
  { status: "selected", projectId: "[projectId]", projectName: "Selected project" },
  { status: "forbidden" },
  { status: "not-found" },
];

export default function ProjectsPage() {
  const currentSummary = describeProjectContext(DEFAULT_PROJECT_CONTEXT);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workspace"
        title="Projects"
        description="Project workspaces scope datasets, experiments, AI assistant conversations, models, and deployments."
        badge={<StatusIndicator tone={currentSummary.tone} label={currentSummary.label} compact />}
        actions={
          <Button
            type="button"
            size="sm"
            disabled
            title="Project persistence is planned for Phase 2"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            New Project (Phase 2)
          </Button>
        }
      />

      <Alert>
        <FolderKanban className="size-4" aria-hidden="true" />
        <AlertTitle>{currentSummary.heading}</AlertTitle>
        <AlertDescription>{currentSummary.description}</AlertDescription>
      </Alert>

      <EmptyState
        icon={<FolderKanban className="size-5" />}
        title="No project records stored"
        description="Phase 1.1 establishes the project directory shell without database persistence or fabricated project records."
        note="Project-scoped routes mount under /projects/[projectId]/... once project storage and tenant ownership are implemented."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to Overview
            </Link>
          </Button>
        }
      />

      <section aria-label="Project context lifecycle" className="space-y-4">
        <SectionHeader
          title="Project Context Navigation States"
          description="Defined shell behaviour across project ownership and selection states."
        />
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-4">State</TableHead>
                <TableHead className="px-4">Context label</TableHead>
                <TableHead className="px-4">Shell &amp; navigation behaviour</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PROJECT_CONTEXT_STATES.map((state) => {
                const info = describeProjectContext(state);
                return (
                  <TableRow key={state.status}>
                    <TableCell className="px-4 font-mono text-xs text-foreground">
                      {state.status}
                    </TableCell>
                    <TableCell className="px-4">
                      <StatusIndicator tone={info.tone} label={info.label} compact />
                    </TableCell>
                    <TableCell className="px-4 text-xs text-muted-foreground">
                      {info.description}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      </section>
    </div>
  );
}

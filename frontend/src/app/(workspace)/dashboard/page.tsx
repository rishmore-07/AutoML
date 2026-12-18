import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FolderKanban, Plus, ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { SystemStatus } from "@/components/system/system-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SITE_CONFIG } from "@/config/site";
import { WORKSPACE_NAV_ITEMS } from "@/lib/navigation";

export const metadata: Metadata = {
  title: "Workspace Overview",
  description:
    "AutoML Studio workspace overview and live system status.",
};

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workspace"
        title="Workspace Overview"
        description="Central entry point for projects, dataset profiling, bounded AutoML experiments, and deployed endpoints."
        badge={
          <Badge variant="outline" className="font-mono text-[11px]">
            {SITE_CONFIG.statusLabel}
          </Badge>
        }
        actions={
          <Button
            type="button"
            size="sm"
            disabled
            title="Project creation is planned for Phase 2"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            New Project (Phase 2)
          </Button>
        }
      />

      <section
        aria-label="Workspace runtime status"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        <SystemStatus />

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardDescription className="font-mono text-xs uppercase">
                Application Shell
              </CardDescription>
              <StatusIndicator tone="success" label="Active" compact />
            </div>
            <CardTitle className="text-base">Design System &amp; Layout</CardTitle>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-muted-foreground">
            Collapsible sidebar, breadcrumbs, semantic tokens, light/dark themes,
            and responsive navigation are active.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardDescription className="font-mono text-xs uppercase">
                Data &amp; Auth
              </CardDescription>
              <StatusIndicator tone="neutral" label="Phase 2" compact />
            </div>
            <CardTitle className="flex items-center gap-1.5 text-base">
              <ShieldCheck
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              Project Data &amp; Access
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-muted-foreground">
            Project records, private object storage, and tenant access are
            planned for later checkpoints.
          </CardContent>
        </Card>
      </section>

      <section aria-label="Projects" className="space-y-4">
        <SectionHeader
          title="Projects"
          description="Projects isolate datasets, experiments, assistant history, models, and deployments."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href="/projects">View Project Context States</Link>
            </Button>
          }
        />

        <EmptyState
          icon={<FolderKanban className="size-5" />}
          title="No projects available yet"
          description="Project creation and dataset uploads will be available after project storage and access are implemented."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href="/">
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                View Platform Overview
              </Link>
            </Button>
          }
        />
      </section>

      <section aria-label="Module availability" className="space-y-4">
        <SectionHeader
          title="Workspace Module Roadmap"
          description="Current availability across global and project-scoped workspace modules."
        />
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-4">Module</TableHead>
                <TableHead className="px-4">Scope</TableHead>
                <TableHead className="px-4">Status</TableHead>
                <TableHead className="px-4">Responsibility</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {WORKSPACE_NAV_ITEMS.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="px-4 font-medium text-foreground">
                    {item.implemented && item.href ? (
                      <Link
                        href={item.href}
                        className="underline-offset-4 hover:underline"
                      >
                        {item.label}
                      </Link>
                    ) : (
                      item.label
                    )}
                  </TableCell>
                  <TableCell className="px-4 font-mono text-xs text-muted-foreground">
                    {item.scope === "project" ? "Project-scoped" : "Global"}
                  </TableCell>
                  <TableCell className="px-4">
                    <StatusIndicator
                      tone={item.implemented ? "success" : "neutral"}
                      label={item.phaseLabel}
                      compact
                    />
                  </TableCell>
                  <TableCell className="px-4 text-xs text-muted-foreground">
                    {item.description}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </section>
    </div>
  );
}

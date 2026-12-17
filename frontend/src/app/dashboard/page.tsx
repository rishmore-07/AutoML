import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FolderKanban, Plus, Server, ShieldCheck } from "lucide-react";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { publicEnv } from "@/config/env";
import { SITE_CONFIG } from "@/config/site";

export const metadata: Metadata = {
  title: "Workspace Overview",
  description:
    "AutoML Studio workspace shell (Phase 0.5 frontend foundation).",
};

export default function DashboardPage() {
  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar currentPath="/dashboard" />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader />

        <main
          id="main-content"
          className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8"
        >
          <PageHeader
            title="Workspace Overview"
            description="Central entry point for projects, dataset profiling, bounded AutoML experiments, and deployed endpoints."
            badge={
              <Badge variant="outline" className="font-mono text-[11px]">
                {SITE_CONFIG.statusLabel}
              </Badge>
            }
            actions={
              <Button type="button" size="sm" disabled title="Available after Phase 0.6–2 API and DB integration">
                <Plus className="size-3.5" aria-hidden="true" />
                New Project (Phase 2)
              </Button>
            }
          />

          {/* Honest runtime configuration status (no fake metrics or data) */}
          <section
            aria-label="Workspace runtime status"
            className="grid grid-cols-1 gap-4 md:grid-cols-3"
          >
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardDescription className="font-mono text-xs uppercase">
                    Frontend Shell
                  </CardDescription>
                  <Badge variant="default" className="font-mono text-[10px]">
                    Active
                  </Badge>
                </div>
                <CardTitle className="text-base">Next.js App Router</CardTitle>
              </CardHeader>
              <CardContent className="text-xs leading-relaxed text-muted-foreground">
                Theme system, responsive navigation, and typed configuration are
                operational in Phase 0.5.
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardDescription className="font-mono text-xs uppercase">
                    Backend Target
                  </CardDescription>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    Phase 0.6
                  </Badge>
                </div>
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <Server className="size-4 text-muted-foreground" aria-hidden="true" />
                  FastAPI Not Connected
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-xs text-muted-foreground">
                <p>Configured endpoint:</p>
                <code className="block truncate rounded bg-muted px-2 py-1 font-mono text-[11px] text-foreground">
                  {publicEnv.apiBaseUrl}
                </code>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardDescription className="font-mono text-xs uppercase">
                    Data &amp; Auth
                  </CardDescription>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    Phases 0.8 &amp; 2
                  </Badge>
                </div>
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <ShieldCheck
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Pending Persistence
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs leading-relaxed text-muted-foreground">
                PostgreSQL metadata, private object storage, and tenant auth
                activate in upcoming checkpoints.
              </CardContent>
            </Card>
          </section>

          {/* Empty project state */}
          <section aria-label="Projects">
            <EmptyState
              icon={<FolderKanban className="size-5" />}
              title="No projects available yet"
              description="Projects, dataset uploads, training leaderboards, and deployments are intentionally inactive in Phase 0.5 until the FastAPI backend and PostgreSQL persistence layers are implemented."
              note="Next checkpoint: Phase 0.6 — FastAPI backend scaffold and /health endpoint."
              actions={
                <>
                  <Button asChild variant="outline" size="sm">
                    <Link href="/">
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      View Platform Overview
                    </Link>
                  </Button>
                </>
              }
            />
          </section>
        </main>
      </div>
    </div>
  );
}

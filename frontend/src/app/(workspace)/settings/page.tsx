import type { Metadata } from "next";
import { Lock, Palette, Server } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { ThemeModeSelector } from "@/components/shared/theme-mode-selector";
import { WorkspacePreferences } from "@/components/shared/workspace-preferences";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { publicEnv } from "@/config/env";
import { SystemStatus } from "@/components/system/system-status";
import { DataTable, Notice, Panel } from "@/features/workspace/ui";
import { PROFILES } from "@/features/workspace/validation";

export const metadata: Metadata = {
  title: "Settings",
  description:
    "AutoML Studio workspace appearance and runtime endpoint configuration.",
};

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Settings"
        description="Manage local interface preferences and inspect configured runtime boundaries."
        badge={<StatusIndicator tone="neutral" label="Local preferences" compact />}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Palette className="size-4 text-muted-foreground" aria-hidden="true" />
              Appearance
            </CardTitle>
            <CardDescription>
              Choose light, dark, or operating-system colour theme.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ThemeModeSelector />
            <p className="text-xs text-muted-foreground">
              Theme preference is stored locally in your browser without
              requiring an account.
            </p>
            <WorkspacePreferences />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Server className="size-4 text-muted-foreground" aria-hidden="true" />
              API Endpoint Configuration
            </CardTitle>
            <CardDescription>
              Public backend origin configured at build or development startup.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p className="text-muted-foreground">
              <code className="font-mono text-foreground">NEXT_PUBLIC_API_BASE_URL</code>
            </p>
            <code className="block break-all rounded-md border border-border bg-muted/70 px-3 py-2 font-mono text-foreground">
              {publicEnv.apiBaseUrl}
            </code>
          </CardContent>
        </Card>
      </div>

      <section aria-label="Live system information"><SystemStatus /></section>

      <Panel title="Resource profiles" description="Provisional developer benchmark settings. Server-side quota and admission decisions are pending.">
        <DataTable rows={Object.entries(PROFILES)} rowKey={([name]) => name} caption="Provisional resource profiles" columns={[{ label: "Profile", cell: ([name]) => <span className="capitalize">{name}</span> }, { label: "CSV MB", cell: ([, profile]) => profile.mb }, { label: "Rows", cell: ([, profile]) => profile.rows }, { label: "Features", cell: ([, profile]) => profile.features }, { label: "Models", cell: ([, profile]) => profile.candidates }, { label: "Time (s)", cell: ([, profile]) => profile.seconds }, { label: "Trials", cell: ([, profile]) => profile.trials }]} />
        <Notice>Standard and Large remain private benchmark profiles. Actual public capacity must be measured and approved.</Notice>
      </Panel>

      <Alert>
        <Lock className="size-4" aria-hidden="true" />
        <AlertTitle>Account, Quotas, and Data Cleanup (Unavailable · Phases 2 &amp; 9)</AlertTitle>
        <AlertDescription>
          Authentication-dependent settings, resource quota displays, API key
          management, and storage cleanup actions remain disabled until Supabase
          Auth and tenant enforcement are implemented.
        </AlertDescription>
      </Alert>
    </div>
  );
}

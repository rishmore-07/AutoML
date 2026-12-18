import type { Metadata } from "next";
import { Lock, Palette, Server } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { ThemeModeSelector } from "@/components/shared/theme-mode-selector";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { publicEnv } from "@/config/env";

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
        badge={<StatusIndicator tone="neutral" label="Shell · Phase 1.1" compact />}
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
            <code className="block truncate rounded-md border border-border bg-muted/70 px-3 py-2 font-mono text-foreground">
              {publicEnv.apiBaseUrl}
            </code>
          </CardContent>
        </Card>
      </div>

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

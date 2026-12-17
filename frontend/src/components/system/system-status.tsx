"use client";

import { CircleAlert, CircleCheck, LoaderCircle, RefreshCw, Server } from "lucide-react";
import { publicEnv } from "@/config/env";
import { useSystemStatus } from "@/hooks/use-system-status";
import type { SystemCheck } from "@/lib/api/system";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const statusLabels: Record<SystemCheck["status"] | "checking", string> = {
  checking: "Checking",
  connected: "Connected",
  "not-ready": "Not ready",
  unavailable: "Unavailable",
  timeout: "Timed out",
  "invalid-response": "Unexpected response",
};

const databaseLabels: Record<SystemCheck["database"], string> = {
  ready: "Database ready",
  unavailable: "Database unavailable",
  "not-configured": "Database not configured",
  unknown: "Unverified",
};

export function SystemStatus() {
  const { checking, check, lastSuccessfulAt, refresh } = useSystemStatus();
  const status = checking ? "checking" : check?.status ?? "unavailable";
  const IndicatorIcon = checking ? LoaderCircle : status === "connected" ? CircleCheck : CircleAlert;
  const database = check?.database ?? "unknown";

  return (
    <Card className="sm:col-span-2">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <Server className="size-4 text-muted-foreground" aria-hidden="true" />
              Backend status
            </CardTitle>
            {check?.info?.name || check?.application?.name ? (
              <p className="text-sm text-foreground">{check.info?.name ?? check.application?.name}</p>
            ) : null}
            <CardDescription className="break-all font-mono text-xs">
              {publicEnv.apiBaseUrl}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge role="status" variant={status === "connected" ? "default" : "outline"}>
              <IndicatorIcon
                className={checking ? "motion-safe:animate-spin" : undefined}
                aria-hidden="true"
              />
              {statusLabels[status]}
            </Badge>
            <Button type="button" size="sm" variant="outline" onClick={refresh} disabled={checking}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Refresh status
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm" aria-busy={checking}>
        {!checking && check?.error ? (
          <p role="alert" className="text-destructive">
            {status === "not-ready" ? "FastAPI is reachable, but a readiness check failed." : check.error.message}
            {check.error.requestId ? (
              <span className="ml-2 break-all font-mono text-xs">Request ID {check.error.requestId}</span>
            ) : null}
          </p>
        ) : null}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Connectivity</dt>
            <dd>{checking ? "Checking" : check?.reachable ? "Reachable" : "Could not reach backend"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Application health</dt>
            <dd>{checking ? "Checking" : check?.healthy ? "Healthy" : "Unverified"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Application readiness</dt>
            <dd>{checking ? "Checking" : check?.readiness === "ready" ? "Ready" : check?.readiness === "not-ready" ? "Not ready" : "Unverified"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">PostgreSQL</dt>
            <dd>{checking ? "Checking" : databaseLabels[database]}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">API version</dt>
            <dd>{check?.info?.api_version ?? check?.application?.api_version ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Application version</dt>
            <dd>{check?.info?.version ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Environment</dt>
            <dd>{check?.info?.environment ?? "—"}</dd>
          </div>
        </dl>
        {check?.info ? (
          <div className="flex flex-wrap gap-1.5">
            <span className="mr-1 text-muted-foreground">Capabilities</span>
            {check.info.capabilities.map((capability) => (
              <Badge key={capability} variant="secondary">{capability}</Badge>
            ))}
          </div>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Last successful check{" "}
          {lastSuccessfulAt ? (
            <time dateTime={lastSuccessfulAt}>{new Date(lastSuccessfulAt).toLocaleString()}</time>
          ) : "—"}
        </p>
      </CardContent>
    </Card>
  );
}

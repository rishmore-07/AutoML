"use client";

import { useState } from "react";
import { Activity } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusIndicator } from "@/components/shared/status-indicator";
import type { DemoWorkspaceData } from "./contracts";
import { Chart } from "./chart";
import {
  DataTable,
  DemoHeader,
  DemoLink,
  Field,
  formatCount,
  NativeSelect,
  Notice,
  Panel,
  Stats,
} from "./ui";

export function Monitoring({ data }: { data: DemoWorkspaceData }) {
  const [range, setRange] = useState("7d");
  const [deploymentId, setDeploymentId] = useState(data.deployments[0].id);
  const { project, monitoring } = data;
  const deployment = data.deployments.find((item) => item.id === deploymentId)!;
  const rows =
    range === "empty"
      ? []
      : range === "24h"
        ? monitoring.series.slice(-1)
        : monitoring.series;
  const total = rows.reduce((sum, row) => sum + row.requests, 0);
  const errors = rows.reduce((sum, row) => sum + row.errors, 0);
  const avg = rows.length
    ? rows.reduce((sum, row) => sum + row.averageMs * row.requests, 0) / total
    : 0;
  const latest = rows.at(-1);
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Monitoring"
        description="Inspect sample service telemetry, drift and monitoring events."
        actions={
          <DemoLink
            projectId={project.id}
            section={`deployments/${deployment.id}`}
          >
            Prediction playground
          </DemoLink>
        }
      />
      <div className="flex flex-wrap items-end gap-4 rounded-lg border border-border bg-card p-4">
        <div className="min-w-0 flex-1 basis-44">
          <Field id="mon-deployment" label="Deployment version">
            <NativeSelect
              id="mon-deployment"
              value={deploymentId}
              onChange={(event) => setDeploymentId(event.target.value)}
            >
              {data.deployments.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.version}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <div className="min-w-40">
          <Field id="monitor-range" label="Observation window">
            <NativeSelect
              id="monitor-range"
              value={range}
              onChange={(event) => setRange(event.target.value)}
            >
              <option value="24h">Last sample day</option>
              <option value="7d">Last 7 sample days</option>
              <option value="30d">Last 30 days (partial)</option>
              <option value="empty">Before sample activity</option>
            </NativeSelect>
          </Field>
        </div>
      </div>
      {!rows.length ? (
        <EmptyState
          icon={<Activity className="size-5" />}
          title="Insufficient monitoring data"
          description="No sample events are available for this observation window. Metrics, drift and model quality need enough observed data."
        />
      ) : (
        <>
          <Stats
            items={[
              { label: "Prediction requests", value: formatCount(total) },
              {
                label: "Successful requests",
                value: formatCount(total - errors),
              },
              {
                label: "Error rate",
                value: `${((errors / total) * 100).toFixed(2)}%`,
                detail: `${errors} errors`,
              },
              {
                label: "Average latency",
                value: `${avg.toFixed(1)} ms`,
                detail: "Request-weighted mean",
              },
            ]}
          />
          <Stats
            items={[
              {
                label: "Latest bucket p95",
                value: `${latest!.p95Ms} ms`,
                detail: latest!.label,
              },
              {
                label: "Latest bucket p99",
                value: `${latest!.p99Ms} ms`,
                detail: latest!.label,
              },
              {
                label: "Observed days",
                value: rows.length,
                detail:
                  range === "30d" ? "Partial 7-day fixture" : "Sample window",
              },
              {
                label: "Ground-truth quality",
                value: "Unavailable",
                detail: "Labels required",
              },
            ]}
          />
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <Chart
              kind="line"
              title="Request volume"
              description="Illustrative per-day prediction requests and errors."
              data={rows.map((row) => ({ ...row }))}
              x="label"
              series={[
                { key: "requests", name: "Requests" },
                { key: "errors", name: "Errors", color: "var(--destructive)" },
              ]}
            />
            <Chart
              kind="line"
              title="Latency percentiles"
              description="Per-bucket average and tail latency in milliseconds."
              data={rows.map((row) => ({ ...row }))}
              x="label"
              series={[
                { key: "averageMs", name: "Average" },
                { key: "p95Ms", name: "p95" },
                { key: "p99Ms", name: "p99" },
              ]}
            />
          </div>
          {range === "24h" ? (
            <Notice>
              No prediction-distribution or drift report was computed for the
              individual sample day. Select the seven-day window to inspect the
              reference report.
            </Notice>
          ) : (
            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              <Chart
                kind="bar"
                title="Prediction distribution"
                description="Successful predictions across the complete seven-day sample window."
                data={monitoring.predictionDistribution.map((point) => ({
                  ...point,
                }))}
                x="label"
                series={[{ key: "value", name: "Predictions" }]}
              />
              <Panel
                title="Drift report"
                description="Seven-day sample observation versus a reference distribution."
              >
                <DataTable
                  rows={monitoring.drift}
                  rowKey={(row) => row.feature}
                  caption="Sample drift values"
                  columns={[
                    { label: "Feature or output", cell: (row) => row.feature },
                    { label: "Drift type", cell: (row) => row.kind },
                    { label: "Score", cell: (row) => row.score.toFixed(2) },
                    {
                      label: "Threshold",
                      cell: (row) => row.threshold.toFixed(2),
                    },
                    {
                      label: "Status",
                      cell: (row) => (
                        <StatusIndicator
                          tone={
                            row.outcome === "shifted" ? "warning" : "success"
                          }
                          compact
                          label={row.outcome}
                        />
                      ),
                    },
                  ]}
                />
              </Panel>
            </div>
          )}
          <Panel title="Monitoring events">
            <DataTable
              rows={
                range === "24h"
                  ? monitoring.events.filter((event) =>
                      event.time.startsWith("2026-12-18"),
                    )
                  : monitoring.events
              }
              rowKey={(event) => event.time}
              caption="Sample monitoring events"
              columns={[
                {
                  label: "Time (UTC)",
                  cell: (event) =>
                    event.time.replace("T", " ").replace("Z", ""),
                },
                {
                  label: "Severity",
                  cell: (event) => (
                    <StatusIndicator
                      compact
                      label={event.type}
                      tone={
                        event.type === "error"
                          ? "error"
                          : event.type === "warning"
                            ? "warning"
                            : "info"
                      }
                    />
                  ),
                },
                { label: "Event", cell: (event) => event.message },
              ]}
            />
          </Panel>
          <Notice tone="warning">
            Data drift and prediction drift are distribution changes. Neither
            establishes deterioration in model accuracy. Suitable ground-truth
            labels are required for performance measurements.
          </Notice>
        </>
      )}
    </div>
  );
}

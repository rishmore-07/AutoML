"use client";

import Link from "next/link";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { Chart } from "./chart";
import type { DemoWorkspaceData, ModelVersion, Project } from "./contracts";
import { demoPath } from "./catalog";
import { METRIC_LABELS, metricText } from "./validation";
import {
  DataTable,
  DemoHeader,
  DemoLink,
  Field,
  NativeSelect,
  Notice,
  Panel,
  Stats,
} from "./ui";

export function ModelDirectory({
  project,
  models,
}: {
  project: Project;
  models: readonly ModelVersion[];
}) {
  const [search, setSearch] = useState("");
  const [state, setState] = useState("all");
  const filtered = models.filter(
    (model) =>
      `${model.name} ${model.algorithm} ${model.version}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (state === "all" || model.status === state),
  );
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Model Registry"
        description="Review illustrative immutable fitted model versions and their publication state."
      />
      <Panel title="Model versions">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 basis-48">
            <Field id="model-search" label="Search models">
              <Input
                id="model-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, algorithm or version"
              />
            </Field>
          </div>
          <div className="w-40">
            <Field id="model-state" label="Lifecycle status">
              <NativeSelect
                id="model-state"
                value={state}
                onChange={(event) => setState(event.target.value)}
              >
                <option value="all">All states</option>
                <option value="registered">Registered</option>
                <option value="archived">Archived</option>
              </NativeSelect>
            </Field>
          </div>
        </div>
        <DataTable
          rows={filtered}
          rowKey={(m) => m.id}
          caption="Sample model registry"
          columns={[
            {
              label: "Model version",
              cell: (m) => (
                <Link
                  className="font-medium text-primary hover:underline"
                  href={demoPath(project.id, `models/${m.id}`)}
                >
                  {m.name} · {m.version}
                </Link>
              ),
            },
            { label: "Algorithm", cell: (m) => m.algorithm },
            {
              label: "Validation metric",
              cell: (m) =>
                `${METRIC_LABELS[m.primaryMetric]} ${metricText(m.primaryMetric, m.primaryValue)}`,
            },
            { label: "Artifact size", cell: (m) => `${m.artifactMb} MB` },
            {
              label: "Lifecycle",
              cell: (m) => (
                <StatusIndicator
                  tone={m.status === "registered" ? "success" : "neutral"}
                  label={m.status}
                  compact
                />
              ),
            },
            {
              label: "Details",
              cell: (m) => (
                <DemoLink projectId={project.id} section={`models/${m.id}`}>
                  Inspect
                </DemoLink>
              ),
            },
          ]}
        />
        {!filtered.length && (
          <p className="text-sm text-muted-foreground">
            No sample models match the filters.
          </p>
        )}
      </Panel>
      <Notice>
        Sample versions describe immutable artifact metadata. Model storage,
        checksums, runtime reload and artifact downloads await backend
        integration.
      </Notice>
    </div>
  );
}

export function ModelDetail({
  data,
  model,
}: {
  data: DemoWorkspaceData;
  model: ModelVersion;
}) {
  const { project, models, experiment, datasets } = data;
  const selected = model.id === data.explanation.modelId;
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title={`${model.name} · ${model.version}`}
        description={`${model.algorithm} · ${model.id}`}
        actions={
          <>
            {selected && (
              <DemoLink
                projectId={project.id}
                section={`models/${model.id}/explain`}
              >
                Explainability
              </DemoLink>
            )}
            <DemoLink projectId={project.id} section="deployments" primary>
              Deployment preview
            </DemoLink>
          </>
        }
      />
      <Stats
        items={[
          {
            label: "Validation metric",
            value: metricText(model.primaryMetric, model.primaryValue),
            detail: METRIC_LABELS[model.primaryMetric],
          },
          {
            label: "Artifact size",
            value: `${model.artifactMb} MB`,
            detail: "Sample metadata",
          },
          { label: "Lifecycle", value: model.status },
          { label: "Created", value: model.createdAt.slice(0, 10) },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Training configuration">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Experiment</dt>
              <dd>
                <Link
                  className="text-primary hover:underline"
                  href={demoPath(
                    project.id,
                    `experiments/${model.experimentId}`,
                  )}
                >
                  {experiment.config.name}
                </Link>
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Dataset version</dt>
              <dd>
                <Link
                  className="text-primary hover:underline"
                  href={demoPath(project.id, `datasets/${model.datasetId}`)}
                >
                  {datasets.find((d) => d.id === model.datasetId)?.version}
                </Link>
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Seed / split</dt>
              <dd>
                {experiment.config.seed} · {experiment.config.train}/
                {experiment.config.validation}/{experiment.config.test}
              </dd>
            </div>
            {Object.entries(model.parameters).map(([key, value]) => (
              <div key={key} className="flex justify-between gap-2">
                <dt className="font-mono text-xs">{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="Evaluation and promotion">
          <p className="text-sm">
            {selected
              ? "Selected by the primary validation metric. Held-out evaluation belongs to this sample winner."
              : "Archived baseline. Final held-out evaluation is unavailable for this version."}
          </p>
          <StatusIndicator
            tone={selected ? "info" : "neutral"}
            label={
              selected ? "Eligible for proposal review" : "Archived sample"
            }
          />
          {selected && (
            <Stats
              items={Object.entries(experiment.finalTest).map(
                ([key, value]) => ({
                  label: METRIC_LABELS[key as keyof typeof METRIC_LABELS],
                  value: value?.toFixed(3) ?? "—",
                }),
              )}
            />
          )}
          <p className="text-xs text-muted-foreground">
            Deployment activation will require persisted approval of the exact
            model version and verified runtime compatibility.
          </p>
        </Panel>
      </div>
      <Panel title="Input schema">
        <DataTable
          rows={model.schema}
          rowKey={(field) => field.name}
          caption="Model input schema"
          columns={[
            { label: "Feature", cell: (f) => <code>{f.name}</code> },
            { label: "Type", cell: (f) => f.type },
            { label: "Required", cell: (f) => (f.required ? "Yes" : "No") },
            {
              label: "Range or categories",
              cell: (f) =>
                f.type === "numerical"
                  ? `${f.min}–${f.max}`
                  : f.categories?.join(", "),
            },
          ]}
        />
      </Panel>
      <Panel title="Version history">
        <DataTable
          rows={models}
          rowKey={(m) => m.id}
          caption="Immutable sample version history"
          columns={[
            {
              label: "Version",
              cell: (m) => (
                <Link
                  className="text-primary font-medium hover:underline"
                  href={demoPath(project.id, `models/${m.id}`)}
                >
                  {m.version}
                </Link>
              ),
            },
            { label: "Algorithm", cell: (m) => m.algorithm },
            { label: "Created", cell: (m) => m.createdAt.slice(0, 10) },
            { label: "State", cell: (m) => m.status },
          ]}
        />
      </Panel>
    </div>
  );
}

export function Explainability({
  data,
  model,
}: {
  data: DemoWorkspaceData;
  model: ModelVersion;
}) {
  const { project, explanation } = data;
  const [observationId, setObservationId] = useState(
    explanation.observations[0].id,
  );
  if (model.id !== explanation.modelId)
    return (
      <div className="space-y-6">
        <DemoHeader
          project={project}
          title="Explainability"
          description={`${model.name} · ${model.version}`}
        />
        <Notice tone="warning">
          No stored sample explanations are available for this archived version.
          Inspect the selected sample model instead.
        </Notice>
        <DemoLink projectId={project.id} section="models/model-v2/explain">
          Selected model explanations
        </DemoLink>
      </div>
    );
  const observation = explanation.observations.find(
    (entry) => entry.id === observationId,
  )!;
  const waterfall = observation.contributions.map((item, index) => {
    const start =
      observation.baseline +
      observation.contributions
        .slice(0, index)
        .reduce((total, prior) => total + prior.value, 0);
    return { ...item, start, end: start + item.value };
  });
  const minimum = Math.min(
    observation.baseline,
    ...waterfall.flatMap((item) => [item.start, item.end]),
  );
  const maximum = Math.max(
    observation.baseline,
    ...waterfall.flatMap((item) => [item.start, item.end]),
  );
  const span = Math.max(maximum - minimum, 0.01);
  const evaluation = explanation.evaluation;
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Explainability"
        description={`${model.name} · ${model.version} · Deterministic sample explanations`}
      />
      <Notice>
        {explanation.note} Reference sample: {explanation.referenceRows} rows.
        Actual SHAP computation is planned for Phase 5.
      </Notice>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Chart
          kind="bar"
          title="Global feature importance"
          description="Illustrative permutation importance on a bounded evaluation sample."
          data={explanation.importance.map((point) => ({ ...point }))}
          x="label"
          series={[{ key: "value", name: "Metric impact" }]}
        />
        <Panel
          title="SHAP contribution distributions"
          description="Five illustrative contribution observations per feature; centered on zero."
        >
          <div className="space-y-3">
            {explanation.shap.map((item) => (
              <div
                key={item.feature}
                className="grid min-w-0 grid-cols-[minmax(90px,0.65fr)_minmax(0,1fr)] items-center gap-2"
              >
                <span className="break-all font-mono text-xs">
                  {item.feature}
                </span>
                <div
                  className="relative h-6 rounded bg-muted/50"
                  aria-label={`${item.feature}: ${item.values.map((value) => value.toFixed(3)).join(", ")}`}
                  role="img"
                >
                  <span className="absolute left-1/2 top-0 h-full w-px bg-border-strong" />
                  {item.values.map((value, index) => (
                    <span
                      key={index}
                      title={value.toFixed(3)}
                      className={`absolute top-1/2 size-2 -translate-y-1/2 rounded-full ${value < 0 ? "bg-warning" : "bg-primary"}`}
                      style={{ left: `${50 + (value / 0.35) * 42}%` }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Amber: negative contribution · Cobalt: positive contribution. Point
            positions encode contribution magnitude.
          </p>
          <details className="text-xs">
            <summary className="cursor-pointer">Contribution values</summary>
            <DataTable
              rows={explanation.shap}
              rowKey={(item) => item.feature}
              caption="SHAP sample values"
              columns={[
                { label: "Feature", cell: (item) => item.feature },
                {
                  label: "Values",
                  cell: (item) =>
                    item.values.map((value) => value.toFixed(3)).join(", "),
                },
              ]}
            />
          </details>
        </Panel>
      </div>
      <Panel
        title="Individual prediction explanation"
        action={
          <div className="w-40">
            <Field id="observation" label="Observation">
              <NativeSelect
                id="observation"
                value={observationId}
                onChange={(event) => setObservationId(event.target.value)}
              >
                {explanation.observations.map((item) => (
                  <option key={item.id}>{item.id}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        }
      >
        <Stats
          items={[
            {
              label: "Baseline",
              value: observation.baseline.toFixed(
                project.task === "classification" ? 3 : 1,
              ),
            },
            {
              label: "Predicted output",
              value: observation.output.toFixed(
                project.task === "classification" ? 3 : 1,
              ),
              detail:
                project.task === "classification"
                  ? "Illustrative probability"
                  : "Price (thousands)",
            },
          ]}
        />
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-medium">Input values</h3>
            <DataTable
              rows={Object.entries(observation.inputs)}
              rowKey={(item) => item[0]}
              caption="Selected sample observation"
              columns={[
                { label: "Feature", cell: (item) => item[0] },
                { label: "Value", cell: (item) => String(item[1]) },
              ]}
            />
          </div>
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-medium">Contribution waterfall</h3>
            <div className="space-y-2">
              {waterfall.map((item) => (
                <div
                  key={item.feature}
                  className="grid grid-cols-[minmax(85px,1fr)_minmax(0,1.5fr)_auto] items-center gap-2 text-xs"
                >
                  <span className="break-all">{item.feature}</span>
                  <div className="relative h-4 rounded bg-muted/70">
                    <span
                      className="absolute top-0 h-full w-px bg-border-strong"
                      style={{
                        left: `${((observation.baseline - minimum) / span) * 100}%`,
                      }}
                    />
                    <span
                      className={`absolute top-0 h-full rounded ${item.value < 0 ? "bg-warning" : "bg-primary"}`}
                      style={{
                        left: `${((Math.min(item.start, item.end) - minimum) / span) * 100}%`,
                        width: `${(Math.abs(item.value) / span) * 100}%`,
                      }}
                    />
                  </div>
                  <span
                    className="font-mono text-numeric"
                    title={`Running output: ${item.end.toFixed(3)}`}
                  >
                    {item.value >= 0 ? "+" : ""}
                    {item.value.toFixed(
                      project.task === "classification" ? 3 : 1,
                    )}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Baseline plus displayed contributions equals the illustrative
              predicted output.
            </p>
          </div>
        </div>
      </Panel>
      <Panel
        title="Held-out evaluation"
        description="Applicable plots and values for the selected sample winner only."
      >
        {evaluation.task === "classification" ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-md border border-border p-4">
              <h3 className="text-sm font-medium">Confusion matrix</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Rows actual · columns predicted
              </p>
              <table className="mt-4 w-full text-center text-sm">
                <thead>
                  <tr>
                    <th></th>
                    {evaluation.labels.map((label) => (
                      <th key={label} scope="col" className="p-2">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {evaluation.confusion.map((row, i) => (
                    <tr key={i}>
                      <th scope="row" className="p-2">
                        {evaluation.labels[i]}
                      </th>
                      {row.map((value, j) => (
                        <td
                          key={j}
                          className={`border border-border p-4 font-mono ${i === j ? "bg-success-muted text-success" : "bg-warning-muted text-foreground"}`}
                        >
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Chart
              kind="line"
              title="ROC curve"
              description="Sample false-positive rate vs true-positive rate."
              data={evaluation.roc.map((point) => ({
                fpr: point.x,
                tpr: point.y,
              }))}
              x="fpr"
              series={[{ key: "tpr", name: "True-positive rate" }]}
            />
            <Chart
              kind="line"
              title="Precision–recall curve"
              description="Sample precision at selected recall values."
              data={evaluation.precisionRecall.map((point) => ({
                recall: point.x,
                precision: point.y,
              }))}
              x="recall"
              series={[{ key: "precision", name: "Precision" }]}
            />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart
              kind="scatter"
              title="Actual vs predicted"
              description="Sample values in thousands of currency units."
              data={evaluation.actualPredicted.map((point) => ({
                actual: point.x,
                predicted: point.y,
              }))}
              x="actual"
              xLabel="Actual"
              series={[{ key: "predicted", name: "Predicted" }]}
            />
            <Chart
              kind="scatter"
              title="Residual scatter"
              description="Actual minus predicted values in the sample."
              data={evaluation.residuals.map((point) => ({
                prediction: point.x,
                residual: point.y,
              }))}
              x="prediction"
              xLabel="Predicted"
              series={[{ key: "residual", name: "Residual" }]}
            />
            <Chart
              kind="bar"
              title="Residual distribution"
              description="Counts for seven illustrative residual observations."
              data={evaluation.histogram.map((p) => ({ ...p }))}
              x="label"
              series={[{ key: "value", name: "Count" }]}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}

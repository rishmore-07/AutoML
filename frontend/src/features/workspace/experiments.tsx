"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Clock3, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { StatusIndicator } from "@/components/shared/status-indicator";
import type {
  Dataset,
  Experiment,
  ExperimentConfig,
  JobStatus,
  Metric,
  Project,
  ResourceProfile,
  Task,
} from "./contracts";
import { demoPath } from "./catalog";
import { Chart } from "./chart";
import {
  ALGORITHMS,
  createExperimentConfig,
  lowerIsBetter,
  METRIC_LABELS,
  metricText,
  PROFILES,
  sortCandidates,
  TASK_METRICS,
  validateExperiment,
} from "./validation";
import {
  DataTable,
  DemoHeader,
  DemoLink,
  ErrorList,
  Field,
  formatCount,
  NativeSelect,
  Notice,
  Panel,
  Stats,
} from "./ui";

export function ExperimentDirectory({
  project,
  experiment,
}: {
  project: Project;
  experiment: Experiment;
}) {
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Experiments"
        description="Configure reproducible experiments and inspect stored sample results."
        actions={
          <DemoLink projectId={project.id} section="experiments/new" primary>
            New experiment
          </DemoLink>
        }
      />
      <Panel title="Experiment history">
        <DataTable
          rows={[experiment]}
          rowKey={(e) => e.id}
          caption="Sample experiments"
          columns={[
            {
              label: "Name",
              cell: (e) => (
                <Link
                  className="font-medium text-primary hover:underline"
                  href={demoPath(project.id, `experiments/${e.id}`)}
                >
                  {e.config.name}
                </Link>
              ),
            },
            { label: "Task", cell: (e) => e.config.task },
            {
              label: "Primary metric",
              cell: (e) => METRIC_LABELS[e.config.metric],
            },
            { label: "Resource profile", cell: (e) => e.config.profile },
            {
              label: "Status",
              cell: () => (
                <StatusIndicator
                  label="Sample completed"
                  tone="success"
                  compact
                />
              ),
            },
            {
              label: "Review",
              cell: (e) => (
                <DemoLink
                  projectId={project.id}
                  section={`experiments/${e.id}/leaderboard`}
                >
                  Leaderboard
                </DemoLink>
              ),
            },
          ]}
        />
      </Panel>
      <Notice>
        Experiments shown here are fixed sample records. Reviewing a
        configuration does not launch training.
      </Notice>
    </div>
  );
}

export function ExperimentForm({
  project,
  datasets,
}: {
  project: Project;
  datasets: readonly Dataset[];
}) {
  const [config, setConfig] = useState(() =>
    createExperimentConfig(datasets[0], project.task),
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const dataset =
    datasets.find((item) => item.id === config.datasetId) ?? datasets[0];
  const limits = PROFILES[config.profile];
  const change = <K extends keyof ExperimentConfig>(
    key: K,
    value: ExperimentConfig[K],
  ) => {
    setConfig((previous) => ({ ...previous, [key]: value }));
    setReviewed(false);
  };
  const targetChoices = dataset.profile.columns.filter(
    (column) =>
      !column.identifier &&
      !config.identifiers.includes(column.name) &&
      (config.task === "classification"
        ? column.type === "categorical" || column.cardinality <= 20
        : column.type === "numerical"),
  );
  const eligibleFeatures = dataset.profile.columns.filter(
    (column) =>
      column.name !== config.target &&
      !column.identifier &&
      !config.identifiers.includes(column.name),
  );
  const selectOptions = <K extends "missing" | "encoding" | "scaling">(
    id: string,
    label: string,
    key: K,
    options: readonly { value: ExperimentConfig[K]; text: string }[],
  ) => (
    <Field id={id} label={label}>
      <NativeSelect
        id={id}
        value={String(config[key])}
        onChange={(event) =>
          change(key, event.target.value as ExperimentConfig[K])
        }
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
  const numberField = (
    id: string,
    label: string,
    key:
      | "train"
      | "validation"
      | "test"
      | "seed"
      | "folds"
      | "seconds"
      | "maxCandidates"
      | "trials",
    min: number,
    max: number,
  ) => (
    <Field id={id} label={label}>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        value={config[key]}
        onChange={(event) => change(key, Number(event.target.value))}
      />
    </Field>
  );
  function selectTask(task: Task) {
    const target =
      dataset.profile.columns.find(
        (column) =>
          !column.identifier &&
          (task === "regression"
            ? column.type === "numerical"
            : column.type === "categorical"),
      )?.name ?? "";
    const preferred =
      dataset.target === target ||
      dataset.profile.columns.some(
        (column) =>
          column.name === dataset.target &&
          (task === "classification"
            ? column.type === "categorical"
            : column.type === "numerical"),
      )
        ? dataset.target
        : target;
    const next = createExperimentConfig(dataset, task);
    setConfig({
      ...next,
      name: config.name,
      target: preferred,
      features: dataset.profile.columns
        .filter((column) => !column.identifier && column.name !== preferred)
        .map((column) => column.name),
    });
    setReviewed(false);
  }
  function profileChange(profile: ResourceProfile) {
    const cap = PROFILES[profile];
    setConfig((previous) => ({
      ...previous,
      profile,
      seconds: Math.min(previous.seconds, cap.seconds),
      maxCandidates: Math.min(previous.maxCandidates, cap.candidates),
      trials: Math.min(previous.trials, cap.trials),
      candidates: previous.candidates.slice(0, cap.candidates),
    }));
    setReviewed(false);
  }
  function review(event: FormEvent) {
    event.preventDefault();
    const next = validateExperiment(config, dataset);
    setErrors(next);
    if (!next.length) setConfirm(true);
  }
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Configure experiment"
        description="Review a typed configuration, provisional budget and scientifically appropriate evaluation settings."
      />
      <form onSubmit={review} noValidate className="space-y-5">
        <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(270px,0.4fr)]">
          <div className="min-w-0 space-y-5">
            <Panel title="Dataset & objective">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field id="experiment-name" label="Experiment name">
                    <Input
                      id="experiment-name"
                      value={config.name}
                      onChange={(event) => change("name", event.target.value)}
                      maxLength={100}
                      required
                    />
                  </Field>
                </div>
                <Field id="dataset-select" label="Dataset version">
                  <NativeSelect
                    id="dataset-select"
                    value={config.datasetId}
                    onChange={(event) => {
                      const next = datasets.find(
                        (item) => item.id === event.target.value,
                      )!;
                      setConfig(createExperimentConfig(next, project.task));
                      setReviewed(false);
                    }}
                  >
                    {datasets.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} · {item.version}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field id="task-select" label="Task type">
                  <NativeSelect
                    id="task-select"
                    value={config.task}
                    onChange={(event) => selectTask(event.target.value as Task)}
                  >
                    <option value="classification">Classification</option>
                    <option value="regression">Regression</option>
                  </NativeSelect>
                </Field>
                <Field id="target-select" label="Target column">
                  <NativeSelect
                    id="target-select"
                    value={config.target}
                    onChange={(event) => {
                      const target = event.target.value;
                      setConfig((previous) => ({
                        ...previous,
                        target,
                        features: dataset.profile.columns
                          .filter(
                            (column) =>
                              column.name !== target &&
                              !column.identifier &&
                              !previous.identifiers.includes(column.name),
                          )
                          .map((column) => column.name),
                      }));
                      setReviewed(false);
                    }}
                  >
                    {targetChoices.map((column) => (
                      <option key={column.name}>{column.name}</option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field id="metric-select" label="Primary validation metric">
                  <NativeSelect
                    id="metric-select"
                    value={config.metric}
                    onChange={(event) =>
                      change("metric", event.target.value as Metric)
                    }
                  >
                    {TASK_METRICS[config.task].map((metric) => (
                      <option key={metric} value={metric}>
                        {METRIC_LABELS[metric]}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
            </Panel>
            <Panel
              title="Feature selection"
              description="Target and identifier columns cannot enter the training feature set."
            >
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">
                  Included features
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {eligibleFeatures.map((column) => (
                    <label
                      key={column.name}
                      className="flex min-w-0 items-center gap-2 rounded-md border border-border p-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="accent-primary"
                        checked={config.features.includes(column.name)}
                        onChange={(event) =>
                          change(
                            "features",
                            event.target.checked
                              ? [...config.features, column.name]
                              : config.features.filter(
                                  (name) => name !== column.name,
                                ),
                          )
                        }
                      />
                      <span className="break-all font-mono text-xs">
                        {column.name}
                      </span>
                      <span className="ml-auto text-xs text-muted-foreground">
                        {column.type}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">
                  Identifier exclusions
                </legend>
                <div className="flex flex-wrap gap-2">
                  {dataset.profile.columns
                    .filter((column) => column.name !== config.target)
                    .map((column) => (
                      <label
                        key={column.name}
                        className="flex items-center gap-2 rounded border border-border px-2 py-1 text-xs"
                      >
                        <input
                          type="checkbox"
                          className="accent-primary"
                          checked={config.identifiers.includes(column.name)}
                          disabled={column.identifier}
                          onChange={(event) => {
                            const identifiers = event.target.checked
                              ? [...config.identifiers, column.name]
                              : config.identifiers.filter(
                                  (name) => name !== column.name,
                                );
                            setConfig((previous) => ({
                              ...previous,
                              identifiers,
                              features: previous.features.filter(
                                (name) => !identifiers.includes(name),
                              ),
                            }));
                          }}
                        />
                        {column.name}
                        {column.identifier ? " (ID)" : ""}
                      </label>
                    ))}
                </div>
              </fieldset>
            </Panel>
            <Panel
              title="Preprocessing and candidate models"
              description="Preprocessing is fitted only within training folds in the future engine."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {selectOptions("missing-policy", "Missing values", "missing", [
                  { value: "median-mode", text: "Median / most frequent" },
                  { value: "constant", text: "Constant imputation" },
                ])}
                {selectOptions("encoding", "Categorical encoding", "encoding", [
                  { value: "one-hot", text: "One-hot (bounded)" },
                  { value: "ordinal", text: "Ordinal" },
                ])}
                {selectOptions("scaling", "Scaling", "scaling", [
                  { value: "auto", text: "Estimator-aware" },
                  { value: "standard", text: "Standard scaling" },
                  { value: "none", text: "None" },
                ])}
                <Field id="imbalance" label="Class imbalance">
                  <NativeSelect
                    id="imbalance"
                    disabled={config.task === "regression"}
                    value={config.imbalance}
                    onChange={(event) =>
                      change(
                        "imbalance",
                        event.target.value as ExperimentConfig["imbalance"],
                      )
                    }
                  >
                    <option value="none">None</option>
                    <option value="balanced">Balanced class weights</option>
                  </NativeSelect>
                </Field>
              </div>
              <fieldset className="space-y-2">
                <legend className="font-medium text-sm">
                  Candidate algorithms
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ALGORITHMS[config.task].map((candidate) => (
                    <label
                      key={candidate}
                      className="flex items-center gap-2 rounded-md border border-border p-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="accent-primary"
                        checked={config.candidates.includes(candidate)}
                        onChange={(event) =>
                          change(
                            "candidates",
                            event.target.checked
                              ? [...config.candidates, candidate]
                              : config.candidates.filter(
                                  (item) => item !== candidate,
                                ),
                          )
                        }
                      />
                      {candidate}
                    </label>
                  ))}
                </div>
              </fieldset>
            </Panel>
            <Panel
              title="Evaluation and split"
              description="Select on validation or cross-validation. Keep the held-out test set for the frozen winner."
            >
              <div className="grid grid-cols-3 gap-3">
                {numberField("train-percent", "Train %", "train", 1, 98)}
                {numberField(
                  "validation-percent",
                  "Validation %",
                  "validation",
                  1,
                  98,
                )}
                {numberField("test-percent", "Test %", "test", 1, 98)}
              </div>
              <div
                className="flex h-2 overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                <span
                  style={{
                    width: `${Math.max(0, Math.min(config.train, 100))}%`,
                  }}
                  className="bg-primary"
                />
                <span
                  style={{
                    width: `${Math.max(0, Math.min(config.validation, 100))}%`,
                  }}
                  className="bg-info"
                />
                <span
                  style={{
                    width: `${Math.max(0, Math.min(config.test, 100))}%`,
                  }}
                  className="bg-success"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Total: {config.train + config.validation + config.test}%
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {numberField(
                  "random-seed",
                  "Random seed",
                  "seed",
                  0,
                  4294967295,
                )}
                {numberField(
                  "cv-folds",
                  "Cross-validation folds",
                  "folds",
                  2,
                  10,
                )}
              </div>
            </Panel>
          </div>
          <aside className="min-w-0 space-y-5">
            <Panel
              title="Resource envelope"
              description="Provisional benchmark profiles · Admission comes from the backend."
            >
              <Field id="profile-select" label="Resource profile">
                <NativeSelect
                  id="profile-select"
                  value={config.profile}
                  onChange={(event) =>
                    profileChange(event.target.value as ResourceProfile)
                  }
                >
                  <option value="lightweight">Lightweight</option>
                  <option value="standard">Standard (private benchmark)</option>
                  <option value="large">Large (private benchmark)</option>
                </NativeSelect>
              </Field>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <dt className="text-muted-foreground">CSV ceiling</dt>
                <dd>{limits.mb} MB</dd>
                <dt className="text-muted-foreground">Rows</dt>
                <dd>{formatCount(limits.rows)}</dd>
                <dt className="text-muted-foreground">Features</dt>
                <dd>{limits.features}</dd>
                <dt className="text-muted-foreground">Model cap</dt>
                <dd>{limits.candidates}</dd>
                <dt className="text-muted-foreground">Time cap</dt>
                <dd>{limits.seconds}s</dd>
                <dt className="text-muted-foreground">Trial cap</dt>
                <dd>{limits.trials}</dd>
              </dl>
              {numberField(
                "time-budget",
                "Training budget (seconds)",
                "seconds",
                1,
                limits.seconds,
              )}
              {numberField(
                "candidate-limit",
                "Maximum candidate models",
                "maxCandidates",
                1,
                limits.candidates,
              )}
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={config.tuning}
                  onChange={(event) => change("tuning", event.target.checked)}
                />{" "}
                Hyperparameter optimisation
              </label>
              {config.tuning &&
                numberField(
                  "trial-limit",
                  "Maximum optimisation trials",
                  "trials",
                  1,
                  limits.trials,
                )}
              <Notice tone="warning">
                These limits are design ceilings, not verified compute capacity.
                Standard and Large remain private benchmark profiles.
              </Notice>
            </Panel>
            <Panel title="Configuration summary">
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt>Target</dt>
                  <dd className="break-all font-mono text-xs">
                    {config.target}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt>Features</dt>
                  <dd>{config.features.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Candidates</dt>
                  <dd>
                    {config.candidates.length} / {config.maxCandidates}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt>Metric</dt>
                  <dd>{METRIC_LABELS[config.metric]}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Budget</dt>
                  <dd>{config.seconds}s</dd>
                </div>
              </dl>
              <ErrorList errors={errors} />
              <Button type="submit" className="w-full">
                Review configuration
              </Button>
              {reviewed && (
                <Notice>
                  <p role="status">
                    Demo draft reviewed. No experiment or training job was
                    submitted.
                  </p>
                </Notice>
              )}
            </Panel>
          </aside>
        </div>
      </form>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogTitle>Review experiment draft</DialogTitle>
          <DialogDescription>
            Confirm the illustrative configuration. Actual admission, queueing
            and training are unavailable.
          </DialogDescription>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt>Experiment</dt>
            <dd>{config.name}</dd>
            <dt>Dataset / target</dt>
            <dd className="break-all">
              {dataset.version} / {config.target}
            </dd>
            <dt>Metric</dt>
            <dd>{METRIC_LABELS[config.metric]}</dd>
            <dt>Split</dt>
            <dd>
              {config.train}/{config.validation}/{config.test}
            </dd>
            <dt>Budget</dt>
            <dd>
              {config.seconds}s · {config.candidates.length} models
            </dd>
          </dl>
          <Button
            onClick={() => {
              setReviewed(true);
              setConfirm(false);
            }}
          >
            Confirm demo review
          </Button>
          <DemoLink projectId={project.id} section="experiments/baseline-run">
            Inspect existing sample job
          </DemoLink>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const STAGES = [
  "Dataset validation",
  "Resource admission",
  "Data splitting",
  "Preprocessing",
  "Candidate model training",
  "Hyperparameter optimisation",
  "Model evaluation",
  "Explainability generation",
  "Artifact publication",
];
const JOB_STATES: JobStatus[] = [
  "queued",
  "running",
  "cancelling",
  "cancelled",
  "completed",
  "failed",
  "timed_out",
];
export const jobLabel = (status: JobStatus) =>
  ({
    queued: "Queued",
    running: "Running",
    cancelling: "Cancelling",
    cancelled: "Cancelled",
    completed: "Completed",
    failed: "Failed",
    timed_out: "Timed out",
  })[status];

export function TrainingDetail({
  project,
  experiment,
}: {
  project: Project;
  experiment: Experiment;
}) {
  const [status, setStatus] = useState<JobStatus>(experiment.job.status);
  const [notice, setNotice] = useState("");
  const stage =
    status === "queued"
      ? -1
      : status === "completed"
        ? 8
        : status === "failed"
          ? 4
          : status === "timed_out"
            ? 5
            : 4;
  const elapsed =
    status === "queued"
      ? 0
      : status === "completed"
        ? experiment.job.elapsed
        : status === "timed_out"
          ? experiment.job.budget
          : 47;
  const completed =
    status === "completed"
      ? experiment.job.candidatesCompleted
      : stage < 4
        ? 0
        : 1;
  const retryable = ["failed", "cancelled", "timed_out"].includes(status);
  const logs =
    status === "completed"
      ? experiment.job.logs
      : status === "queued"
        ? [
            {
              time: "10:00:00",
              level: "info",
              message: "Sample job waiting for a worker slot.",
            },
          ]
        : [
            ...experiment.job.logs.slice(0, 2),
            {
              time: "10:00:47",
              level: ["failed", "timed_out"].includes(status)
                ? "error"
                : "info",
              message: `Illustrative job state: ${jobLabel(status)}.`,
            },
          ];
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Training job"
        description={`${experiment.config.name} · ${experiment.job.id} · Sample status scenarios`}
        actions={
          <DemoLink
            projectId={project.id}
            section={`experiments/${experiment.id}/leaderboard`}
            primary
          >
            Model leaderboard
          </DemoLink>
        }
      />
      <Notice>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-medium">Preview a job state</p>
            <p className="text-xs">
              Scenarios are fixed illustrative snapshots. No worker is running.
            </p>
          </div>
          <div className="w-44">
            <Field id="job-status" label="Sample state">
              <NativeSelect
                id="job-status"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as JobStatus);
                  setNotice("");
                }}
              >
                {JOB_STATES.map((state) => (
                  <option key={state} value={state}>
                    {jobLabel(state)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        </div>
      </Notice>
      <Stats
        items={[
          { label: "Job status", value: jobLabel(status) },
          {
            label: "Elapsed / budget",
            value: `${elapsed}s / ${experiment.job.budget}s`,
          },
          {
            label: "Models completed",
            value: `${completed} / ${experiment.job.candidatesTotal}`,
          },
          {
            label: "Trials completed",
            value:
              status === "completed"
                ? experiment.job.completedTrials
                : stage < 4
                  ? 0
                  : 2,
          },
        ]}
      />
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel
          title="Execution stages"
          description="State and stage are shown independently of a percentage."
        >
          <ol className="space-y-3">
            {STAGES.map((name, index) => (
              <li key={name} className="flex items-center gap-3 text-sm">
                {stage > index || status === "completed" ? (
                  <CheckCircle2
                    className="size-4 text-success"
                    aria-hidden="true"
                  />
                ) : stage === index ? (
                  <Clock3 className="size-4 text-primary" aria-hidden="true" />
                ) : (
                  <Circle
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
                <span className="flex-1">{name}</span>
                <span className="text-xs text-muted-foreground">
                  {stage > index || status === "completed"
                    ? "Done"
                    : stage === index
                      ? jobLabel(status)
                      : "Pending"}
                </span>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Resource and control summary">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <dt>Peak RAM</dt>
            <dd>
              {status === "queued"
                ? "Unavailable"
                : `${experiment.job.peakMemoryMb} MB · sample`}
            </dd>
            <dt>CPU</dt>
            <dd>
              {status === "running"
                ? `${experiment.job.cpuPercent}% · sample`
                : "Unavailable"}
            </dd>
            <dt>Budget</dt>
            <dd>{experiment.job.budget}s</dd>
            <dt>Retry</dt>
            <dd>{retryable ? "Eligible for review" : "Unavailable"}</dd>
          </dl>
          {status === "failed" || status === "timed_out" ? (
            <Notice tone="warning">
              <strong>
                {status === "failed"
                  ? "Sample candidate failure"
                  : "Sample deadline exceeded"}
              </strong>
              <p>Inspect the stored logs and retry eligibility.</p>
            </Notice>
          ) : status === "completed" && experiment.job.warning ? (
            <Notice tone="warning">{experiment.job.warning}</Notice>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="outline"
                  disabled={
                    !(["queued", "running"] as JobStatus[]).includes(status)
                  }
                >
                  Preview cancellation
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogTitle>Cancellation review</DialogTitle>
                <DialogDescription>
                  A real cancellation would ask the worker to stop, then wait
                  for acknowledgement. This review changes only the sample
                  state.
                </DialogDescription>
                <DialogClose asChild>
                  <Button
                    onClick={() => {
                      setStatus("cancelling");
                      setNotice("Sample cancellation scenario selected.");
                    }}
                  >
                    Preview cancelling state
                  </Button>
                </DialogClose>
              </DialogContent>
            </Dialog>
            <Button
              variant="outline"
              disabled={!retryable}
              onClick={() =>
                setNotice(
                  "Sample retry eligibility reviewed. No job was queued.",
                )
              }
            >
              Review retry
            </Button>
          </div>
          {notice && (
            <p role="status" className="text-sm text-muted-foreground">
              {notice}
            </p>
          )}
        </Panel>
      </div>
      <Panel
        title="Candidate model progress"
        description="Illustrative per-candidate execution state and recorded duration."
      >
        <DataTable
          rows={experiment.candidates}
          rowKey={(candidate) => candidate.id}
          caption="Sample candidate progress"
          columns={[
            { label: "Candidate", cell: (candidate) => candidate.algorithm },
            {
              label: "State",
              cell: (candidate) => {
                const index = experiment.candidates.indexOf(candidate);
                const state =
                  status === "completed"
                    ? candidate.status
                    : status === "queued" || index > completed
                      ? "queued"
                      : index < completed
                        ? "completed"
                        : status;
                return (
                  <StatusIndicator
                    compact
                    label={jobLabel(state)}
                    tone={
                      state === "completed"
                        ? "success"
                        : state === "failed" || state === "timed_out"
                          ? "error"
                          : "neutral"
                    }
                  />
                );
              },
            },
            {
              label: "Training time",
              cell: (candidate) =>
                status === "completed" ? `${candidate.durationSeconds}s` : "—",
            },
          ]}
        />
      </Panel>
      <Panel title="Structured sample logs">
        <DataTable
          rows={logs}
          rowKey={(log) => log.time + log.message}
          caption="Sample execution logs"
          columns={[
            {
              label: "Time",
              cell: (log) => (
                <span className="font-mono text-xs">{log.time}</span>
              ),
            },
            {
              label: "Level",
              cell: (log) => (
                <StatusIndicator
                  compact
                  tone={
                    log.level === "error"
                      ? "error"
                      : log.level === "warning"
                        ? "warning"
                        : "info"
                  }
                  label={log.level}
                />
              ),
            },
            { label: "Message", cell: (log) => log.message },
          ]}
        />
      </Panel>
    </div>
  );
}

export function Leaderboard({
  project,
  experiment,
}: {
  project: Project;
  experiment: Experiment;
}) {
  const [metric, setMetric] = useState<Metric>(experiment.config.metric);
  const [sort, setSort] = useState<Metric | "duration" | "latency" | "size">(
    experiment.config.metric,
  );
  const [descending, setDescending] = useState(
    !lowerIsBetter(experiment.config.metric),
  );
  const sorted = sortCandidates(experiment.candidates, sort, descending);
  const successful = experiment.candidates.filter(
    (candidate) =>
      candidate.status === "completed" &&
      candidate.validation[metric] !== undefined,
  );
  const selected = experiment.candidates.find(
    (candidate) => candidate.id === experiment.selectedCandidateId,
  )!;
  const metrics = TASK_METRICS[project.task];
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Model leaderboard"
        description="Compare illustrative validation metrics, training cost and inference latency."
        actions={
          <DemoLink projectId={project.id} section="models/model-v2/explain">
            Explain selected model
          </DemoLink>
        }
      />
      <Stats
        items={[
          {
            label: "Primary metric",
            value: METRIC_LABELS[experiment.config.metric],
          },
          { label: "Selected model", value: selected.algorithm },
          {
            label: "Validation result",
            value: metricText(
              experiment.config.metric,
              selected.validation[experiment.config.metric],
            ),
          },
          {
            label: "Candidates",
            value: experiment.candidates.length,
            detail: "Includes failed candidate",
          },
        ]}
      />
      <Panel
        title="Validation comparison"
        description={`Ranking uses the primary validation metric. Failed candidates remain visible. Sample resource profile: ${experiment.config.profile} · ${experiment.config.seconds}s budget · up to ${experiment.config.maxCandidates} candidates.`}
      >
        <div className="flex flex-wrap gap-3">
          <div className="min-w-40">
            <Field id="leaderboard-sort" label="Sort by">
              <NativeSelect
                id="leaderboard-sort"
                value={sort}
                onChange={(event) => {
                  const value = event.target.value as typeof sort;
                  setSort(value);
                  setDescending(
                    !(
                      ["duration", "latency", "size"].includes(value) ||
                      lowerIsBetter(value as Metric)
                    ),
                  );
                }}
              >
                {metrics.map((item) => (
                  <option key={item} value={item}>
                    {METRIC_LABELS[item]}
                  </option>
                ))}
                <option value="duration">Training duration</option>
                <option value="latency">Inference latency</option>
                <option value="size">Artifact size</option>
              </NativeSelect>
            </Field>
          </div>
          <div className="min-w-32">
            <Field id="sort-direction" label="Direction">
              <NativeSelect
                id="sort-direction"
                value={descending ? "desc" : "asc"}
                onChange={(event) =>
                  setDescending(event.target.value === "desc")
                }
              >
                <option value="desc">Descending</option>
                <option value="asc">Ascending</option>
              </NativeSelect>
            </Field>
          </div>
        </div>
        <DataTable
          rows={sorted}
          rowKey={(candidate) => candidate.id}
          caption="Validation candidate comparison"
          columns={[
            {
              label: "Candidate",
              cell: (c) => (
                <div className="font-medium">
                  {c.algorithm}
                  {c.id === experiment.selectedCandidateId && (
                    <p className="text-xs text-primary">Selected</p>
                  )}
                  {c.failure && (
                    <p className="max-w-48 text-xs text-destructive">
                      {c.failure}
                    </p>
                  )}
                </div>
              ),
            },
            {
              label: "Status",
              cell: (c) => (
                <StatusIndicator
                  compact
                  label={c.status}
                  tone={c.status === "completed" ? "success" : "error"}
                />
              ),
            },
            ...metrics.map((m) => ({
              label: METRIC_LABELS[m],
              cell: (c: typeof selected) => (
                <span className="whitespace-nowrap font-mono">
                  {metricText(m, c.validation[m])}
                </span>
              ),
            })),
            { label: "Train (s)", cell: (c) => c.durationSeconds },
            { label: "Latency (ms)", cell: (c) => c.latencyMs ?? "—" },
            { label: "Size (MB)", cell: (c) => c.artifactMb ?? "—" },
            {
              label: "Hyperparameters",
              cell: (c) => (
                <code className="text-xs break-all">
                  {JSON.stringify(c.parameters)}
                </code>
              ),
            },
          ]}
        />
      </Panel>
      <div className="flex items-end gap-3">
        <div className="w-52">
          <Field id="chart-metric" label="Chart metric">
            <NativeSelect
              id="chart-metric"
              value={metric}
              onChange={(event) => setMetric(event.target.value as Metric)}
            >
              {metrics.map((m) => (
                <option key={m} value={m}>
                  {METRIC_LABELS[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">
          {lowerIsBetter(metric)
            ? "Lower values are better"
            : "Higher values are better"}
        </p>
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Chart
          kind="bar"
          title={`${METRIC_LABELS[metric]} · validation`}
          description="Common validation partition for completed sample candidates."
          data={successful.map((candidate) => ({
            label: candidate.algorithm,
            value: candidate.validation[metric]!,
          }))}
          x="label"
          series={[{ key: "value", name: METRIC_LABELS[metric] }]}
        />
        <Chart
          kind="scatter"
          title="Quality vs training cost"
          description="Review metric and elapsed training seconds together."
          data={successful.map((candidate) => ({
            seconds: candidate.durationSeconds,
            value: candidate.validation[metric]!,
            label: candidate.algorithm,
          }))}
          x="seconds"
          xLabel="Training (seconds)"
          series={[{ key: "value", name: METRIC_LABELS[metric] }]}
        />
        <Chart
          kind="scatter"
          title="Quality vs inference latency"
          description="Illustrative trade-offs among completed models."
          data={successful.map((candidate) => ({
            latency: candidate.latencyMs!,
            value: candidate.validation[metric]!,
            label: candidate.algorithm,
          }))}
          x="latency"
          xLabel="Latency (ms)"
          series={[{ key: "value", name: METRIC_LABELS[metric] }]}
        />
        <Panel
          title="Pareto trade-off"
          description="A candidate is dominated when another is at least as good on the metric and latency, and better on one."
        >
          <ul className="space-y-2">
            {successful.map((candidate) => {
              const dominated = successful.some(
                (other) =>
                  other !== candidate &&
                  (lowerIsBetter(metric)
                    ? other.validation[metric]! <= candidate.validation[metric]!
                    : other.validation[metric]! >=
                      candidate.validation[metric]!) &&
                  other.latencyMs! <= candidate.latencyMs! &&
                  (other.validation[metric] !== candidate.validation[metric] ||
                    other.latencyMs! < candidate.latencyMs!),
              );
              return (
                <li
                  key={candidate.id}
                  className="flex justify-between gap-2 border-b border-border pb-2 text-sm"
                >
                  <span>{candidate.algorithm}</span>
                  <StatusIndicator
                    compact
                    label={dominated ? "Dominated" : "Pareto-efficient"}
                    tone={dominated ? "neutral" : "info"}
                  />
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
      <Panel
        title="Held-out test evaluation"
        description={`${selected.algorithm} only · ${formatCount(experiment.testRows)} untouched test records · sample evaluation`}
      >
        <Stats
          items={metrics.map((m) => ({
            label: METRIC_LABELS[m],
            value: metricText(m, experiment.finalTest[m]),
          }))}
        />
        <Notice>
          Candidate comparisons above are validation metrics. Only the frozen
          sample winner has a final test evaluation. Classification precision,
          recall and F1 use the positive class; regression price errors use
          thousands of currency units.
        </Notice>
      </Panel>
    </div>
  );
}

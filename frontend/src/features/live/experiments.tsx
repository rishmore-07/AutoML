"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/page-header";
import {
  DataTable,
  ErrorList,
  Field,
  NativeSelect,
  Notice,
  Panel,
  Stats,
} from "@/features/workspace/ui";
import { Chart } from "@/features/workspace/chart";
import { isJsonObject } from "@/lib/api/errors";
import { errorMessage, useAuth } from "./auth";
import {
  isDatasetPage,
  isDeleted,
  isProfile,
  pathDataset,
  pathProject,
  type LiveDataset,
  type LiveProfile,
  type LiveProject,
} from "./contracts";
import { useResource } from "./use-resource";

type Admission = {
  decision: string;
  warnings: string[];
  reasons: string[];
  estimates: Record<string, number>;
};
type Evaluation = {
  metrics: Record<string, number | null>;
  standard_deviation?: Record<string, number | null>;
  unavailable: Record<string, string>;
  charts: {
    confusion_matrix?: number[][];
    labels?: string[];
    positive_class?: string | null;
    roc?: number[][];
    precision_recall?: number[][];
    actual_predicted?: number[][];
    class_curves?: {
      label: string;
      roc: number[][];
      precision_recall: number[][];
    }[];
    residual_histogram?: { edges: number[]; counts: number[] };
    residual_summary?: Record<string, number>;
  };
};
type Candidate = {
  algorithm: string;
  status: string;
  reason?: string;
  evaluation?: Evaluation;
  duration_seconds?: number;
  peak_rss_kib?: number;
  outperforms_baseline?: boolean | null;
  trial_number?: number;
  hyperparameters?: Record<string, unknown>;
};
type Trial = {
  number: number;
  algorithm: string;
  status: string;
  parameters: Record<string, unknown>;
  folds: Record<string, number | null>[];
  objective?: number;
  evaluation?: Evaluation;
  duration_seconds?: number;
  reason?: string;
};
type Result = {
  candidates: Candidate[];
  winner?: string | null;
  selection?: string;
  duration_seconds?: number;
  error?: string | null;
  optimisation?: {selected_trial?: number; sampler?: string; search_space_version?: string} | null;
  preparation?: {
    split: { sizes: Record<string, number>; sha256: string; strategy: string };
    warnings: string[];
  };
};
type Model = {
  id: string;
  version: number;
  algorithm: string;
  evaluation: Evaluation;
  artifact_bytes: number;
  sha256: string;
  reload_verified: boolean;
  fit_seconds: number;
  peak_rss_kib: number;
  dependencies: Record<string, string>;
  hyperparameters: Record<string, unknown>;
};
type Experiment = {
  id: string;
  config: {
    name: string;
    metric: string;
    task: string;
    target: string;
    features: string[];
    algorithms: string[];
    budget_seconds: number;
    seed: number;
    strategy?: string;
    sampler?: string;
    trial_budget?: number;
    cv_folds?: number;
  };
  admission: Admission;
  created_at: string;
  job: {
    id: string;
    status: string;
    stage: string;
    logs: string[];
    attempt_count: number;
    max_attempts: number;
    elapsed_seconds: number;
    heartbeat_at?: string | null;
    failure_message?: string | null;
    ready_at?: string | null;
    result: Result | null;
    trial_history?: Trial[];
  } | null;
  model: Model | null;
};
const isAdmission = (v: unknown): v is Admission =>
  isJsonObject(v) &&
  typeof v.decision === "string" &&
  Array.isArray(v.warnings) &&
  Array.isArray(v.reasons) &&
  isJsonObject(v.estimates);
const activeJob = (status?: string) =>
  ["queued", "claimed", "running", "cancel_requested", "retry_wait"].includes(
    status ?? "",
  );
const isExperiment = (v: unknown): v is Experiment =>
  isJsonObject(v) &&
  typeof v.id === "string" &&
  typeof v.created_at === "string" &&
  isJsonObject(v.config) &&
  typeof v.config.name === "string" &&
  typeof v.config.metric === "string" &&
  isAdmission(v.admission) &&
  (v.job === null ||
    (isJsonObject(v.job) &&
      Array.isArray(v.job.logs) &&
      typeof v.job.status === "string" &&
      (v.job.result === null ||
        (isJsonObject(v.job.result) &&
          Array.isArray(v.job.result.candidates))))) &&
  (v.model === null ||
    (isJsonObject(v.model) &&
      isJsonObject(v.model.evaluation) &&
      isJsonObject(v.model.evaluation.metrics) &&
      isJsonObject(v.model.evaluation.charts)));
const isExperimentList = (v: unknown): v is { items: Experiment[] } =>
  isJsonObject(v) && Array.isArray(v.items) && v.items.every(isExperiment);
const path = (id: string) => `${pathProject(id)}/experiments` as const;
const url = (id: string) => `/projects/${id}/experiments`;
const names: Record<string, string> = {
  baseline: "Dummy baseline",
  logistic: "Logistic regression",
  classification_tree: "Decision tree classifier",
  classification_forest: "Random forest classifier",
  sgd_classifier: "SGD classifier",
  ridge: "Ridge regression",
  regression_tree: "Decision tree regressor",
  regression_forest: "Random forest regressor",
  sgd_regressor: "SGD regressor",
};
const classificationMetrics = [
  "accuracy",
  "precision",
  "recall",
  "f1",
  "balanced_accuracy",
  "roc_auc",
  "average_precision",
];
const regressionMetrics = ["mae", "mse", "rmse", "r2", "mape"];
const lower = ["mae", "mse", "rmse", "mape"];
const format = (v: number | null | undefined) =>
  v == null ? "Unavailable" : v.toFixed(4);

function AdmissionPanel({ value }: { value: Admission }) {
  return (
    <Panel
      title="Resource admission"
      description="Provisional estimates based on selected features and configured bounds."
    >
      <Notice tone={value.decision.startsWith("accepted") ? "info" : "warning"}>
        <strong>{value.decision.replaceAll("_", " ")}</strong>
        {[...value.reasons, ...value.warnings].map((message) => (
          <p key={message}>{message}</p>
        ))}
      </Notice>
      <Stats
        items={[
          {
            label: "Transformed width bound",
            value: value.estimates.transformed_width_upper_bound,
          },
          {
            label: "Estimated peak",
            value: `${(value.estimates.estimated_peak_bytes / 1048576).toFixed(1)} MiB`,
          },
          {
            label: "Worker memory limit",
            value: `${value.estimates.worker_memory_limit_bytes / 1048576} MiB`,
          },
          { label: "Budget", value: `${value.estimates.budget_seconds}s` },
        ]}
      />
    </Panel>
  );
}

function Configuration({
  project,
  dataset,
  profile,
}: {
  project: LiveProject;
  dataset: LiveDataset;
  profile: LiveProfile;
}) {
  const { api } = useAuth();
  const router = useRouter();
  const id = useId();
  const classification = dataset.task === "classification";
  const choices = classification
    ? [
        "logistic",
        "classification_tree",
        "classification_forest",
        "sgd_classifier",
      ]
    : ["ridge", "regression_tree", "regression_forest", "sgd_regressor"];
  const [name, setName] = useState("Training experiment");
  const [metric, setMetric] = useState(classification ? "f1" : "rmse");
  const [features, setFeatures] = useState(
    profile.statistics.columns
      .filter(
        (c) =>
          c.name !== dataset.target_column &&
          !c.identifier &&
          c.type !== "datetime",
      )
      .map((c) => c.name),
  );
  const [algorithms, setAlgorithms] = useState(choices.slice(0, 2));
  const [budget, setBudget] = useState(90);
  const [seed, setSeed] = useState(42);
  const [train, setTrain] = useState(60);
  const [validation, setValidation] = useState(20);
  const [categories, setCategories] = useState(16);
  const [numeric, setNumeric] = useState("median");
  const [categorical, setCategorical] = useState("most_frequent");
  const [scaling, setScaling] = useState("auto");
  const [sparse, setSparse] = useState(true);
  const [weights, setWeights] = useState("none");
  const [resourceProfile, setResourceProfile] = useState("lightweight");
  const [strategy, setStrategy] = useState("random");
  const [trainingStrategy, setTrainingStrategy] = useState("quick");
  const [sampler, setSampler] = useState("random");
  const [trials, setTrials] = useState(5);
  const [folds, setFolds] = useState(3);
  const [review, setReview] = useState<{ input: string; value: Admission }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = JSON.stringify({
    name,
    dataset_id: dataset.id,
    dataset_version: dataset.version,
    target: dataset.target_column,
    task: dataset.task,
    metric,
    features,
    algorithms,
    budget_seconds: budget,
    seed,
    train_percent: train,
    validation_percent: validation,
    test_percent: 100 - train - validation,
    max_categories: categories,
    numeric_imputation: numeric,
    categorical_imputation: categorical,
    scaling,
    sparse,
    class_weight: weights,
    profile: resourceProfile,
    split_strategy: strategy,
    strategy: trainingStrategy,
    sampler,
    trial_budget: trials,
    cv_folds: folds,
  });
  const accepted =
    review?.input === input && review.value.decision.startsWith("accepted");
  const options = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: input,
  };
  const submit = async (create: boolean) => {
    setError("");
    setBusy(true);
    try {
      if (create) {
        const item = await api(path(project.id), isExperiment, options);
        router.push(`${url(project.id)}/${item.id}`);
      } else {
        const value = await api(
          `${path(project.id)}/admission`,
          isAdmission,
          options,
        );
        setReview({ input, value });
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const toggle = (items: string[], item: string) =>
    items.includes(item) ? items.filter((c) => c !== item) : [...items, item];
  const select = (
    key: string,
    label: string,
    value: string,
    setter: (v: string) => void,
    values: string[],
  ) => (
    <Field id={`${id}-${key}`} label={label}>
      <NativeSelect
        id={`${id}-${key}`}
        value={value}
        onChange={(e) => setter(e.target.value)}
      >
        {values.map((v) => (
          <option key={v} value={v}>
            {v.replaceAll("_", " ")}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
  const number = (
    key: string,
    label: string,
    value: number,
    setter: (v: number) => void,
    min: number,
    max: number,
  ) => (
    <Field id={`${id}-${key}`} label={label}>
      <Input
        id={`${id}-${key}`}
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => setter(Number(e.target.value))}
      />
    </Field>
  );
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(false);
      }}
    >
      <Panel
        title="Experiment configuration"
        description="The target and task are confirmed on the dataset. Change them there before configuring a new experiment."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-name`} label="Experiment name">
            <Input
              id={`${id}-name`}
              value={name}
              required
              minLength={3}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <div>
            <div className="text-xs text-muted-foreground">
              Confirmed target and task
            </div>
            <p className="font-medium break-words">
              {dataset.target_column} · {dataset.task}
            </p>
            <Link
              className="text-sm text-primary underline"
              href={`/projects/${project.id}/datasets/${dataset.id}`}
            >
              Edit target on dataset
            </Link>
          </div>
          {select(
            "metric",
            "Primary metric",
            metric,
            setMetric,
            classification ? classificationMetrics : regressionMetrics,
          )}
          {select(
            "profile",
            "Resource profile",
            resourceProfile,
            setResourceProfile,
            ["lightweight", "standard", "large"],
          )}
          {number(
            "budget",
            "Training budget (seconds)",
            budget,
            setBudget,
            20,
            120,
          )}
          {number("seed", "Random seed", seed, setSeed, 0, 4294967295)}
          <Field id={`${id}-training`} label="Training strategy">
            <NativeSelect id={`${id}-training`} value={trainingStrategy} onChange={event => setTrainingStrategy(event.target.value)}>
              <option value="quick">Quick Training</option>
              <option value="optimised">Optimised Training</option>
            </NativeSelect>
          </Field>
          {select("strategy", "Split strategy", strategy, setStrategy, [
            "random",
            "temporal",
            "group",
          ])}
        </div>
        {trainingStrategy === "optimised" && (
          <>
            <Notice tone="info">Optimised Training uses cross-validation on development data and reserves time for final refitting. A maximum of five trials is shared across all candidates.</Notice>
            <div className="grid gap-3 sm:grid-cols-3">
              {select("sampler", "Search sampler", sampler, setSampler, ["random", "tpe"])}
              {number("trials", "Global trial budget", trials, setTrials, 1, 5)}
              {number("folds", "Cross-validation folds", folds, setFolds, 2, 3)}
            </div>
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          {number("train", "Training %", train, setTrain, 40, 80)}
          {number("val", "Validation %", validation, setValidation, 10, 40)}
          <div className="text-sm">
            Held-out test %
            <p className="font-mono text-lg">{100 - train - validation}</p>
          </div>
        </div>
      </Panel>
      <Panel
        title="Input features"
        description="Excluded columns are omitted from every fitted pipeline. Identifier-like and datetime features require exclusion."
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {profile.statistics.columns
            .filter((c) => c.name !== dataset.target_column)
            .map((c) => (
              <label
                key={c.name}
                className="flex items-start gap-2 rounded border p-2 text-sm break-all"
              >
                <input
                  type="checkbox"
                  checked={features.includes(c.name)}
                  onChange={() => setFeatures(toggle(features, c.name))}
                />{" "}
                <span>
                  {c.name}
                  <span className="block text-xs text-muted-foreground">
                    {c.type}
                    {c.identifier ? " · potential identifier" : ""}
                  </span>
                </span>
              </label>
            ))}
        </div>
      </Panel>
      <Panel
        title="Preprocessing and candidates"
        description="Encoding is bounded and fitted on the permitted development partition. Select up to three eligible candidates; the dummy baseline is automatic."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {select("numeric", "Numerical imputation", numeric, setNumeric, [
            "median",
            "mean",
            "zero",
          ])}
          {select(
            "categorical",
            "Categorical imputation",
            categorical,
            setCategorical,
            ["most_frequent", "constant"],
          )}
          {select("scaling", "Scaling", scaling, setScaling, ["auto", "none"])}
          {number(
            "bound",
            "Maximum categories per feature",
            categories,
            setCategories,
            2,
            32,
          )}
          {classification &&
            select("weights", "Class weighting", weights, setWeights, [
              "none",
              "balanced",
            ])}
          <label className="flex gap-2 items-center text-sm">
            <input
              type="checkbox"
              checked={sparse}
              onChange={(e) => setSparse(e.target.checked)}
            />{" "}
            Prefer sparse encoding
          </label>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {choices.map((algorithm) => (
            <label
              key={algorithm}
              className="flex gap-2 rounded border p-3 text-sm"
            >
              <input
                type="checkbox"
                checked={algorithms.includes(algorithm)}
                onChange={() => setAlgorithms(toggle(algorithms, algorithm))}
              />{" "}
              {names[algorithm]}
            </label>
          ))}
        </div>
        <ErrorList errors={error ? [error] : []} />
        <div className="flex gap-3 flex-wrap">
          <Button type="submit" disabled={busy}>
            Review admission
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !accepted}
            onClick={() => void submit(true)}
          >
            Create experiment
          </Button>
        </div>
      </Panel>
      {review?.input === input && <AdmissionPanel value={review.value} />}
    </form>
  );
}

function SelectedDataset({
  project,
  dataset,
}: {
  project: LiveProject;
  dataset: LiveDataset;
}) {
  const profile = useResource(
    `${pathDataset(project.id, dataset.id)}/profile`,
    isProfile,
  );
  return profile.data ? (
    <Configuration project={project} dataset={dataset} profile={profile.data} />
  ) : (
    <p role="status">
      {profile.error ? errorMessage(profile.error) : "Loading dataset profile…"}
    </p>
  );
}

export function LiveExperiments({ project }: { project: LiveProject }) {
  const datasets = useResource(
    `${pathProject(project.id)}/datasets?limit=50`,
    isDatasetPage,
  );
  const experiments = useResource(path(project.id), isExperimentList);
  const hasActive =
    experiments.data?.items.some((e) => activeJob(e.job?.status)) ?? false;
  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(
      experiments.refresh,
      experiments.error ? 5000 : 2000,
    );
    return () => clearInterval(timer);
  }, [hasActive, experiments.error, experiments.refresh]);
  const [selected, setSelected] = useState("");
  const id = useId();
  const ready =
    datasets.data?.items.filter(
      (d) => d.status === "ready" && d.target_column && d.task,
    ) ?? [];
  const dataset = ready.find((d) => d.id === selected);
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={project.name}
        title="Experiments"
        description="Configure and execute bounded local training on private, profiled datasets."
        actions={<Button asChild variant="outline"><Link href={`/projects/${project.id}/explainability`}>Explainability</Link></Button>}
      />
      <Panel
        title="Experiment history"
        action={
          <Button variant="outline" onClick={experiments.refresh}>
            Refresh
          </Button>
        }
      >
        {!!experiments.error && (
          <ErrorList errors={[errorMessage(experiments.error)]} />
        )}
        {experiments.loading ? (
          <p role="status">Loading experiment history…</p>
        ) : (
          <DataTable
            caption="Experiment history"
            rows={experiments.data?.items ?? []}
            rowKey={(e) => e.id}
            columns={[
              {
                label: "Experiment",
                cell: (e) => (
                  <Link
                    className="font-medium text-primary underline"
                    href={`${url(project.id)}/${e.id}`}
                  >
                    {e.config.name}
                  </Link>
                ),
              },
              { label: "Task", cell: (e) => e.config.task },
              { label: "Metric", cell: (e) => e.config.metric },
              { label: "Status", cell: (e) => e.job?.status ?? "draft" },
              {
                label: "Selected model",
                cell: (e) => (e.model ? names[e.model.algorithm] : "—"),
              },
            ]}
          />
        )}
      </Panel>
      <Panel title="New experiment">
        <Field
          id={`${id}-dataset`}
          label="Training dataset"
          hint="Only profiled datasets with confirmed targets can be selected."
        >
          <NativeSelect
            id={`${id}-dataset`}
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Select a dataset</option>
            {ready.map((d) => (
              <option value={d.id} key={d.id}>
                {d.filename} · {d.task}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {!!datasets.error && (
          <ErrorList errors={[errorMessage(datasets.error)]} />
        )}
        {!ready.length && (
          <Link
            className="text-sm text-primary underline"
            href={`/projects/${project.id}/datasets`}
          >
            Upload and profile a dataset
          </Link>
        )}
      </Panel>
      {dataset && (
        <SelectedDataset
          key={dataset.id + dataset.updated_at}
          dataset={dataset}
          project={project}
        />
      )}
    </div>
  );
}

function EvaluationCharts({ evaluation }: { evaluation: Evaluation }) {
  const charts = evaluation.charts;
  const curve = (
    title: string,
    points: number[][],
    x: string,
    y: string,
    kind: "line" | "scatter" = "line",
  ) => (
    <Chart
      title={title}
      description="Bounded points from the final held-out test partition."
      kind={kind}
      data={points.map(([a, b]) => ({ x: a, y: b }))}
      x="x"
      xLabel={x}
      yLabel={y}
      series={[{ key: "y", name: y }]}
    />
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {charts.confusion_matrix && charts.labels && (
        <Panel
          title="Confusion matrix"
          description={
            charts.positive_class
              ? `Positive class: ${charts.positive_class}. Rows are actual, columns predicted.`
              : "Rows are actual, columns predicted."
          }
        >
          <DataTable
            caption="Confusion matrix"
            rows={charts.confusion_matrix.map((row, i) => ({
              row,
              label: charts.labels![i],
            }))}
            rowKey={(r) => r.label}
            columns={[
              { label: "Actual", cell: (r) => r.label },
              ...charts.labels.map((label, i) => ({
                label,
                cell: (r: { row: number[] }) => r.row[i],
              })),
            ]}
          />
        </Panel>
      )}
      {charts.roc &&
        curve(
          "ROC curve",
          charts.roc,
          "False positive rate",
          "True positive rate",
        )}
      {charts.precision_recall &&
        curve(
          "Precision-recall curve",
          charts.precision_recall,
          "Recall",
          "Precision",
        )}
      {charts.class_curves?.map((c) => (
        <div key={c.label} className="space-y-3">
          {curve(
            `ROC · ${c.label}`,
            c.roc,
            "False positive rate",
            "True positive rate",
          )}
          {curve(
            `Precision-recall · ${c.label}`,
            c.precision_recall,
            "Recall",
            "Precision",
          )}
        </div>
      ))}
      {charts.actual_predicted &&
        curve(
          "Actual vs predicted",
          charts.actual_predicted,
          "Actual",
          "Predicted",
          "scatter",
        )}
      {charts.residual_histogram && (
        <Chart
          title="Residual distribution"
          description="Actual minus predicted, grouped into ten bins."
          kind="bar"
          data={charts.residual_histogram.counts.map((count, i) => ({
            bin: charts.residual_histogram!.edges[i].toFixed(2),
            count,
          }))}
          x="bin"
          series={[{ key: "count", name: "Observations" }]}
        />
      )}
      {charts.residual_summary && (
        <Panel title="Residual summary">
          <Stats
            items={Object.entries(charts.residual_summary).map(
              ([label, value]) => ({ label, value: format(value) }),
            )}
          />
        </Panel>
      )}
    </div>
  );
}

type ExplanationJob = {
  id: string;
  status: string;
  stage: string;
  failure_message?: string;
  config?: {method: string};
};
type Explanation = {
  method: string;
  sample_rows: number;
  output_scale?: string;
  explained_class?: string;
  global: {feature: string; importance: number; std?: number}[];
  native_tree_importance?: {feature: string; importance: number}[];
  native_linear_coefficients?: {representation: string; classes: string[] | null; features: string[]; coefficients: number[][]};
  sampled_contributions?: number[][];
  caveats: string[];
  local?: {
    base_value: number;
    output: number;
    prediction: string;
    probabilities?: Record<string, number>;
    contributions: {feature: string; value: string | null; contribution: number}[];
  };
};
const isExplanationJob = (v: unknown): v is ExplanationJob =>
  isJsonObject(v) && typeof v.id === "string" && typeof v.status === "string" && typeof v.stage === "string";
const isExplanationJobs = (v: unknown): v is {items: ExplanationJob[]} =>
  isJsonObject(v) && Array.isArray(v.items) && v.items.every(isExplanationJob);
const isExplanation = (v: unknown): v is Explanation =>
  isJsonObject(v) && typeof v.method === "string" && Array.isArray(v.global) && Array.isArray(v.caveats);

function ExplanationWaterfall({local}: {local: NonNullable<Explanation["local"]>}) {
  const steps = local.contributions.map((row, index) => {
    const before = local.base_value + local.contributions.slice(0, index)
      .reduce((sum, previous) => sum + previous.contribution, 0);
    return {label: row.feature, before, after: before + row.contribution, change: row.contribution};
  });
  const rows = [
    {label: "Expected output", before: 0, after: local.base_value, change: local.base_value},
    ...steps,
    {label: "Explained output", before: 0, after: local.output, change: local.output},
  ];
  const min = Math.min(0, ...rows.flatMap(row => [row.before, row.after]));
  const max = Math.max(0, ...rows.flatMap(row => [row.before, row.after]));
  const width = Math.max(max - min, 1e-12);
  return (
    <figure className="space-y-3 rounded-md border border-border p-4">
      <figcaption>
        <h3 className="text-sm font-medium">Additive waterfall</h3>
        <p className="text-xs text-muted-foreground">Each bar spans the model output before and after a signed contribution.</p>
      </figcaption>
      <ul className="space-y-2">
        {rows.map((row, index) => {
          const total = index === 0 || index === rows.length - 1;
          const left = 100 * (Math.min(row.before, row.after) - min) / width;
          const span = 100 * Math.abs(row.after - row.before) / width;
          return (
            <li key={index} className="grid grid-cols-[minmax(72px,1fr)_2fr_minmax(58px,auto)] items-center gap-2 text-xs"
                aria-label={`${row.label}: ${format(row.before)} to ${format(row.after)}`}>
              <span className="break-words">{row.label}</span>
              <div className="relative h-5 rounded bg-muted" aria-hidden="true">
                <div className={`absolute h-full rounded ${total ? "bg-primary" : row.change >= 0 ? "bg-success" : "bg-destructive"}`}
                     style={{left: `${left}%`, width: `${span}%`}} />
              </div>
              <span className="text-right font-mono">{!total && row.change > 0 ? "+" : ""}{format(row.change)}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">Output range {format(min)} to {format(max)}</p>
    </figure>
  );
}

function ExplanationPanel({project, experiment, model}: {project: LiveProject; experiment: Experiment; model: Model}) {
  const {api} = useAuth();
  const base = `${path(project.id)}/${experiment.id}/explanations` as const;
  const jobs = useResource(base, isExplanationJobs);
  const [method, setMethod] = useState("permutation");
  const [budget, setBudget] = useState(60);
  const [sample, setSample] = useState(32);
  const [background, setBackground] = useState(24);
  const [selected, select] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = jobs.data?.items.some(job => activeJob(job.status));
  const completed = jobs.data?.items.filter(job => job.status === "completed") ?? [];
  const selectedJob = completed.find(job => job.id === selected) ?? completed[0];
  const result = useResource(selectedJob ? `${base}/${selectedJob.id}/result` : null, isExplanation);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(jobs.refresh, 1500);
    return () => clearInterval(timer);
  }, [active, jobs.refresh]);
  const request = async () => {
    setBusy(true);
    setError("");
    try {
      const job = await api(base, isExplanationJob, {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({model_id: model.id, method, budget_seconds: budget, sample_size: sample, background_size: background})});
      select(job.id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      jobs.refresh();
      setBusy(false);
    }
  };
  const cancel = async (job: ExplanationJob) => {
    try {
      await api(`${pathProject(project.id)}/jobs/${job.id}/cancel`, isExplanationJob, {method: "POST"});
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      jobs.refresh();
    }
  };
  const data = result.data;
  return <Panel title="Model explainability" description="Request a private, bounded explanation for this fitted model. Explanation work shares the training queue and can be cancelled independently.">
    <ErrorList errors={[error, jobs.error ? errorMessage(jobs.error) : "", result.error ? errorMessage(result.error) : ""].filter(Boolean)} />
    <div className="flex flex-wrap gap-3 items-end">
      <Field id="explanation-method" label="Explainability method">
        <NativeSelect id="explanation-method" value={method} onChange={e => setMethod(e.target.value)}>
          <option value="permutation">Permutation importance</option>
          {!model.algorithm.startsWith("sgd") && <option value="shap">SHAP (binary classification or regression)</option>}
        </NativeSelect>
      </Field>
      <Field id="explanation-budget" label="Budget (seconds)">
        <Input id="explanation-budget" type="number" min={20} max={120} value={budget} onChange={e => setBudget(Number(e.target.value))} />
      </Field>
      <Field id="explanation-sample" label="Held-out sample rows">
        <Input id="explanation-sample" type="number" min={10} max={64} value={sample} onChange={e => setSample(Number(e.target.value))} />
      </Field>
      {method === "shap" && <Field id="explanation-background" label="Development background rows">
        <Input id="explanation-background" type="number" min={10} max={32} value={background} onChange={e => setBackground(Number(e.target.value))} />
      </Field>}
      <Button disabled={busy} onClick={() => void request()}>Request explanation</Button>
    </div>
    <DataTable caption="Explanation requests" rows={jobs.data?.items ?? []} rowKey={j => j.id} columns={[
      {label: "Method", cell: j => j.config?.method ?? "Explanation"},
      {label: "Status", cell: j => <span role="status">{j.status} · {j.failure_message ?? j.stage}</span>},
      {label: "Action", cell: j => activeJob(j.status) && j.status !== "cancel_requested" ? <Button variant="outline" onClick={() => void cancel(j)}>Cancel explanation</Button> : j.status === "completed" ? <Button variant="outline" onClick={() => select(j.id)}>View explanation</Button> : null},
    ]} />
    {data && <>
      <p className="text-sm">{data.method} · {data.sample_rows} held-out observations{data.output_scale && ` · ${data.output_scale}`}{data.explained_class && ` · Class ${data.explained_class}`}</p>
      <Chart title="Global feature importance" description={data.method === "shap" ? "Mean absolute grouped SHAP contribution on the sampled test observations." : "Decrease in primary metric performance after permuting each original feature."}
        kind="bar" data={data.global.map(row => ({feature: row.feature, importance: row.importance}))}
        x="feature" series={[{key: "importance", name: "Importance"}]} />
      {data.native_tree_importance && <Chart title="Native tree importance" description="Grouped impurity-based importance from the fitted estimator."
        kind="bar" data={data.native_tree_importance} x="feature" series={[{key: "importance", name: "Impurity importance"}]} />}
      {data.native_linear_coefficients && <details><summary>Native linear coefficients</summary><p className="text-sm text-muted-foreground">{data.native_linear_coefficients.representation}</p>
        <pre className="overflow-x-auto text-xs">{JSON.stringify(data.native_linear_coefficients, null, 2)}</pre></details>}
      {data.sampled_contributions && <Chart title="Sampled SHAP contributions" description="Signed contributions for sampled held-out observations, displayed for up to eight original features."
        kind="scatter" data={data.sampled_contributions.flatMap(row => row.slice(0, 8).map((contribution, index) => ({feature: index + 1, label: data.global[index].feature, contribution})))}
        x="feature" xLabel="Feature index" series={[{key: "contribution", name: "SHAP contribution"}]} />}
      {data.local && <>
        <Stats items={[{label: "Prediction", value: data.local.prediction}, {label: "Base output", value: format(data.local.base_value)}, {label: "Explained output", value: format(data.local.output)}]} />
        <Chart title="Individual prediction contributions" description="Signed contributions grouped by original feature; their sum plus the base equals the explained output."
          kind="bar" data={data.local.contributions.map(row => ({feature: row.feature, contribution: row.contribution}))}
          x="feature" series={[{key: "contribution", name: "Contribution"}]} />
        <DataTable caption="Individual feature contributions" rows={data.local.contributions} rowKey={row => row.feature} columns={[
          {label: "Feature", cell: row => row.feature}, {label: "Value", cell: row => row.value ?? "Missing"},
          {label: "Contribution", cell: row => format(row.contribution)},
        ]} />
        <ExplanationWaterfall local={data.local} />
        {data.local.probabilities && <Stats items={Object.entries(data.local.probabilities).map(([label,value]) => ({label: `Probability ${label}`, value: format(value)}))} />}
      </>}
      {data.caveats.map(caveat => <Notice key={caveat} tone="info">{caveat}</Notice>)}
    </>}
  </Panel>;
}

export function LiveExplanations({project}: {project: LiveProject}) {
  const experiments = useResource(path(project.id), isExperimentList);
  const models = experiments.data?.items.filter(item => item.model) ?? [];
  const [selected, select] = useState("");
  const item = models.find(model => model.id === selected) ?? models[0];
  return <div className="space-y-5">
    <PageHeader title="Explainability" eyebrow={project.name} description="Inspect private explanations for completed model versions." />
    {experiments.error != null && <ErrorList errors={[errorMessage(experiments.error)]} />}
    {models.length > 0 && <Field id="explanation-model" label="Model version"><NativeSelect id="explanation-model" value={item.id} onChange={event => select(event.target.value)}>
      {models.map(model => <option key={model.id} value={model.id}>{model.config.name} · {names[model.model!.algorithm]}</option>)}
    </NativeSelect></Field>}
    {item?.model ? <ExplanationPanel key={item.id} project={project} experiment={item} model={item.model} /> :
      <Notice tone="info">{experiments.loading ? "Loading completed models…" : "Complete a training experiment to request explanations."}</Notice>}
  </div>;
}

export function LiveExperimentDetail({
  project,
  experimentId,
}: {
  project: LiveProject;
  experimentId: string;
}) {
  const { api } = useAuth();
  const router = useRouter();
  const resource = useResource(
    `${path(project.id)}/${experimentId}`,
    isExperiment,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sort, setSort] = useState("primary");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const running = busy || activeJob(resource.data?.job?.status);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(resource.refresh, resource.error ? 5000 : 1500);
    return () => clearInterval(timer);
  }, [running, resource.error, resource.refresh]);
  const item = resource.data;
  if (!item)
    return (
      <div>
        <PageHeader
          title="Experiment"
          description="Private experiment details."
        />
        {resource.error ? (
          <ErrorList errors={[errorMessage(resource.error)]} />
        ) : (
          <p role="status">Loading experiment…</p>
        )}
      </div>
    );
  const job = item.job;
  const result = job?.result;
  const model = item.model;
  const optimised = item.config.strategy === "optimised";
  const trials = job?.trial_history ?? [];
  const objectives = trials.filter(trial => trial.status === "completed" && trial.objective != null).map(trial => trial.objective!);
  const bestObjective = objectives.length ? (lower.includes(item.config.metric) ? Math.min(...objectives) : Math.max(...objectives)) : null;
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`${path(project.id)}/${experimentId}/start`, isExperiment, {
        method: "POST",
        headers: { "Idempotency-Key": experimentId },
        timeoutMs: 10000,
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      resource.refresh();
    }
  };
  const cancel = async () => {
    if (!job) return;
    setBusy(true);
    setError("");
    try {
      await api(
        `${pathProject(project.id)}/jobs/${job.id}/cancel`,
        isExperiment,
        { method: "POST" },
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      resource.refresh();
    }
  };
  const remove = async () => {
    try {
      await api(`${path(project.id)}/${experimentId}`, isDeleted, {
        method: "DELETE",
      });
      router.push(url(project.id));
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const candidates = [...(result?.candidates ?? [])].sort((a, b) => {
    if (sort === "duration")
      return (
        (a.duration_seconds ?? Infinity) - (b.duration_seconds ?? Infinity)
      );
    const av = a.evaluation?.metrics[item.config.metric],
      bv = b.evaluation?.metrics[item.config.metric];
    if (av == null) return bv == null ? 0 : 1;
    if (bv == null) return -1;
    return (lower.includes(item.config.metric) ? 1 : -1) * (av - bv);
  });
  const completedEvaluations = candidates.filter(
    (candidate) => candidate.status === "completed",
  ).length;
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={project.name}
        title={item.config.name}
        description={`${item.config.task} · Target ${item.config.target} · Primary metric ${item.config.metric}`}
        actions={
          <Button asChild variant="outline">
            <Link href={url(project.id)}>Experiment history</Link>
          </Button>
        }
      />
      <ErrorList
        errors={[
          error,
          resource.error ? errorMessage(resource.error) : "",
        ].filter(Boolean)}
      />
      <AdmissionPanel value={item.admission} />
      <Panel
        title="Training execution"
        description="Training runs independently in the durable worker. You can leave this page and return to the persisted results."
        action={
          !job ? (
            <Button disabled={busy} onClick={() => void start()}>
              Start training
            </Button>
          ) : activeJob(job.status) && job.status !== "cancel_requested" ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void cancel()}
            >
              Cancel training
            </Button>
          ) : null
        }
      >
        <p role="status" className="font-medium">
          {job?.status.replaceAll("_", " ") ?? (busy ? "Submitting" : "Draft")}{" "}
          {job?.stage && `· ${job.stage}`}
        </p>
        {job && (
          <p className="text-xs break-all text-muted-foreground">
            Job ID {job.id}
          </p>
        )}
        {job && (
          <Stats
            items={[
              {
                label: "Attempt",
                value: `${job.attempt_count} / ${job.max_attempts}`,
              },
              { label: "Elapsed execution", value: `${job.elapsed_seconds}s` },
              {
                label: "Completed evaluations",
                value: `${completedEvaluations} / ${item.config.algorithms.length + 1}`,
              },
              {
                label: "Last heartbeat",
                value: job.heartbeat_at
                  ? new Date(job.heartbeat_at).toLocaleTimeString()
                  : "Waiting",
              },
            ]}
          />
        )}
        {job?.status === "retry_wait" && job.ready_at && (
          <Notice tone="warning">
            Retry eligible after {new Date(job.ready_at).toLocaleTimeString()}{" "}
            within the original budget.
          </Notice>
        )}
        {job?.failure_message && (
          <Notice tone="warning">{job.failure_message}</Notice>
        )}
        {job?.logs && (
          <ul className="space-y-1 text-sm text-muted-foreground">
            {job.logs.map((log, i) => (
              <li key={i}>{log}</li>
            ))}
          </ul>
        )}
        {result?.error && result.error !== job?.failure_message && (
          <Notice tone="warning">{result.error}</Notice>
        )}
        {result?.preparation?.warnings.map((w) => (
          <Notice key={w} tone="warning">
            {w}
          </Notice>
        ))}
        {result?.preparation && (
          <p className="text-xs break-all">
            Split: {result.preparation.split.strategy} ·{" "}
            {Object.entries(result.preparation.split.sizes)
              .map(([k, v]) => `${k} ${v}`)
              .join(" · ")}{" "}
            · checksum {result.preparation.split.sha256}
          </p>
        )}
      </Panel>
      {optimised && (
        <Panel title="Optimisation trials" description="Each trial occupies a durable global budget slot before fitting. Fold scores use development data only.">
          <Stats items={[
            {label: "Attempted", value: `${trials.length} / ${item.config.trial_budget}`},
            {label: "Completed", value: trials.filter(t => t.status === "completed").length},
            {label: "Pruned", value: trials.filter(t => t.status === "pruned").length},
            {label: "Failed or interrupted", value: trials.filter(t => ["failed", "interrupted", "timed_out", "cancelled"].includes(t.status)).length},
            {label: "Remaining", value: Math.max(0, (item.config.trial_budget ?? 5) - trials.length)},
            {label: activeJob(job?.status) ? "Remaining time" : "Unused time budget", value: `${Math.max(0, item.config.budget_seconds - (job?.elapsed_seconds ?? 0))}s`},
            {label: "Best observed objective", value: format(bestObjective)},
            {label: "Elapsed execution", value: `${job?.elapsed_seconds ?? 0}s`},
          ]} />
          {trials.some(t => t.objective != null) && <Chart
            title="Trial history" description="Completed trial objective in global execution order."
            kind="line" data={trials.filter(t => t.objective != null).map(t => ({trial: t.number, objective: t.objective!}))}
            x="trial" series={[{key: "objective", name: item.config.metric}]}
          />}
          <DataTable caption="Optimisation trial history" rows={trials} rowKey={t => String(t.number)} columns={[
            {label: "Trial", cell: t => t.number},
            {label: "Algorithm", cell: t => names[t.algorithm]},
            {label: "Status", cell: t => t.status + (t.number === result?.optimisation?.selected_trial ? " · Selected" : "")},
            {label: "Folds", cell: t => `${t.folds.length} / ${item.config.cv_folds}`},
            {label: "Mean", cell: t => format(t.objective)},
            {label: "Std. dev.", cell: t => format(t.evaluation?.standard_deviation?.[item.config.metric])},
            {label: "Duration (s)", cell: t => format(t.duration_seconds)},
            {label: "Parameters and folds", cell: t => <details><summary>Inspect</summary>{t.reason && <p className="text-xs">{t.reason}</p>}<pre className="text-xs whitespace-pre-wrap">{JSON.stringify({parameters: t.parameters, folds: t.folds}, null, 2)}</pre></details>},
          ]} />
        </Panel>
      )}
      <Panel
        title={optimised ? "Cross-validation leaderboard" : "Validation leaderboard"}
        description={optimised ? "Baseline and best eligible trial per algorithm use the same development folds. Selection freezes before held-out evaluation." : "Baseline and candidate metrics use only validation observations. Selection freezes before held-out test evaluation."}
        action={
          <NativeSelect
            aria-label="Leaderboard sorting"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="primary">Primary metric</option>
            <option value="duration">Training duration</option>
          </NativeSelect>
        }
      >
        <DataTable
          caption={optimised ? "Cross-validation leaderboard" : "Validation leaderboard"}
          rows={candidates}
          rowKey={(c) => c.algorithm}
          columns={[
            { label: "Algorithm", cell: (c) => names[c.algorithm] },
            {
              label: "Status",
              cell: (c) =>
                c.status +
                (c.algorithm === result?.winner ? " · Selected" : ""),
            },
            {
              label: item.config.metric,
              cell: (c) => format(c.evaluation?.metrics[item.config.metric]),
            },
            ...(optimised ? [
              {label: "CV std. dev.", cell: (c: Candidate) => format(c.evaluation?.standard_deviation?.[item.config.metric])},
              {label: "Completed trials", cell: (c: Candidate) => c.algorithm === "baseline" ? "—" : trials.filter(t => t.algorithm === c.algorithm && t.status === "completed").length},
            ] : []),
            { label: "Duration (s)", cell: (c) => format(c.duration_seconds) },
            {
              label: "Peak RSS (MiB)",
              cell: (c) =>
                c.peak_rss_kib ? (c.peak_rss_kib / 1024).toFixed(1) : "—",
            },
            {
              label: "Baseline comparison",
              cell: (c) =>
                c.outperforms_baseline == null
                  ? "—"
                  : c.outperforms_baseline
                    ? "Improved"
                    : "No improvement",
            },
            {
              label: "Details",
              cell: (c) =>
                c.reason ?? (
                  <details>
                    <summary>Metrics</summary>
                    {Object.entries(c.evaluation?.metrics ?? {}).map(
                      ([k, v]) => (
                        <p key={k}>
                          {k}: {format(v)}
                        </p>
                      ),
                    )}
                    {c.hyperparameters && <pre className="whitespace-pre-wrap text-xs">{JSON.stringify(c.hyperparameters, null, 2)}</pre>}
                  </details>
                ),
            },
          ]}
        />
        {result?.selection && <p className="text-sm">{result.selection}</p>}
      </Panel>
      {model && (
        <>
          <Panel
            title="Selected model"
            description={`${names[model.algorithm]} · Version ${model.version}`}
          >
            <Stats
              items={[
                {
                  label: "Pipeline artifact",
                  value: `${(model.artifact_bytes / 1024).toFixed(1)} KiB`,
                },
                {
                  label: "Reload verified",
                  value: model.reload_verified ? "Yes" : "No",
                },
                {
                  label: "Final estimator fit",
                  value: `${model.fit_seconds.toFixed(2)}s`,
                },
                ...(result?.optimisation?.selected_trial ? [{label: "Selected trial", value: result.optimisation.selected_trial}] : []),
                {
                  label: "Execution duration",
                  value: `${result?.duration_seconds?.toFixed(2)}s`,
                },
              ]}
            />
            <p className="text-xs break-all">SHA-256 {model.sha256}</p>
            <details className="text-sm">
              <summary>Hyperparameters and dependency versions</summary>
              <pre className="overflow-x-auto text-xs">
                {JSON.stringify(
                  {
                    hyperparameters: model.hyperparameters,
                    dependencies: model.dependencies,
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
          </Panel>
          <Panel
            title="Final held-out test metrics"
            description="Fresh pipeline fitted on training and validation together, then evaluated on the untouched test partition."
          >
            <Stats
              items={Object.entries(model.evaluation.metrics).map(
                ([label, value]) => ({
                  label,
                  value: format(value),
                  detail: model.evaluation.unavailable[label],
                }),
              )}
            />
            <EvaluationCharts evaluation={model.evaluation} />
          </Panel>
          <ExplanationPanel project={project} experiment={item} model={model} />
        </>
      )}
      <Panel title="Stored configuration">
        <p className="text-sm">
          Seed {item.config.seed} · {item.config.budget_seconds}s ·{" "}
          {item.config.features.length} features
        </p>
        <p className="text-xs break-words">{item.config.features.join(", ")}</p>
        <details>
          <summary className="text-sm">Exact configuration</summary>
          <pre className="overflow-x-auto text-xs">
            {JSON.stringify(item.config, null, 2)}
          </pre>
        </details>
        {!running && (
          <div className="flex gap-3 flex-wrap">
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(!confirmDelete)}
            >
              Delete experiment
            </Button>
            {confirmDelete && (
              <Button variant="destructive" onClick={() => void remove()}>
                Confirm deletion
              </Button>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

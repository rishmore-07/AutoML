import type {
  CandidateResult,
  Dataset,
  ExperimentConfig,
  InputField,
  Metric,
  PredictionRequest,
  ResourceProfile,
  Task,
} from "./contracts";

export const PROFILES: Record<
  ResourceProfile,
  {
    mb: number;
    rows: number;
    features: number;
    candidates: number;
    seconds: number;
    trials: number;
  }
> = {
  lightweight: {
    mb: 10,
    rows: 25000,
    features: 50,
    candidates: 3,
    seconds: 120,
    trials: 5,
  },
  standard: {
    mb: 100,
    rows: 100000,
    features: 100,
    candidates: 5,
    seconds: 300,
    trials: 20,
  },
  large: {
    mb: 500,
    rows: 1000000,
    features: 200,
    candidates: 8,
    seconds: 900,
    trials: 50,
  },
};
export const METRIC_LABELS: Record<Metric, string> = {
  accuracy: "Accuracy",
  precision: "Precision",
  recall: "Recall",
  f1: "F1 score",
  rocAuc: "ROC-AUC",
  prAuc: "PR-AUC",
  mae: "MAE",
  rmse: "RMSE",
  r2: "R²",
  mape: "MAPE",
};
export const TASK_METRICS: Record<Task, Metric[]> = {
  classification: ["accuracy", "precision", "recall", "f1", "rocAuc", "prAuc"],
  regression: ["mae", "rmse", "r2", "mape"],
};
export const ALGORITHMS: Record<Task, string[]> = {
  classification: [
    "Logistic Regression",
    "Decision Tree",
    "Random Forest",
    "SGD Classifier",
    "Gradient Boosting",
  ],
  regression: [
    "Linear Regression",
    "Ridge Regression",
    "Decision Tree Regressor",
    "Random Forest Regressor",
    "SGD Regressor",
    "Gradient Boosting",
  ],
};
export const lowerIsBetter = (metric: Metric) =>
  ["mae", "rmse", "mape"].includes(metric);
export const metricText = (metric: Metric, value: number | undefined) =>
  value === undefined
    ? "—"
    : metric === "mape"
      ? `${value.toFixed(1)}%`
      : value.toFixed(metric === "mae" || metric === "rmse" ? 2 : 3);

export function validateProject(name: string, description: string): string[] {
  const errors: string[] = [];
  if (name.trim().length < 3 || name.trim().length > 80)
    errors.push("Project name must contain 3–80 characters.");
  if (description.trim().length > 500)
    errors.push("Description must contain at most 500 characters.");
  return errors;
}

export function validateCsv(file: {
  name: string;
  size: number;
  type: string;
}): string | undefined {
  if (!/\.csv$/i.test(file.name))
    return "Choose a CSV file with a .csv extension.";
  if (!Number.isFinite(file.size) || file.size <= 0)
    return "The selected file is empty.";
  if (file.size > 500_000_000)
    return "File exceeds the provisional 500 MB intake ceiling.";
  if (
    file.type &&
    ![
      "text/csv",
      "application/csv",
      "text/plain",
      "application/vnd.ms-excel",
      "application/octet-stream",
    ].includes(file.type)
  )
    return "The reported file type is incompatible with CSV.";
}

export function createExperimentConfig(
  dataset: Dataset,
  task: Task,
): ExperimentConfig {
  const identifiers = dataset.profile.columns
    .filter((column) => column.identifier)
    .map((column) => column.name);
  return {
    name: "Baseline experiment",
    datasetId: dataset.id,
    target: dataset.target,
    task,
    metric: task === "classification" ? "f1" : "rmse",
    features: dataset.profile.columns
      .filter((column) => column.name !== dataset.target && !column.identifier)
      .map((column) => column.name),
    identifiers,
    candidates: ALGORITHMS[task].slice(0, 3),
    missing: "median-mode",
    encoding: "one-hot",
    scaling: "auto",
    imbalance: task === "classification" ? "balanced" : "none",
    train: 70,
    validation: 15,
    test: 15,
    seed: 42,
    folds: 5,
    tuning: true,
    seconds: 120,
    maxCandidates: 3,
    trials: 5,
    profile: "lightweight",
  };
}

export function validateExperiment(
  config: ExperimentConfig,
  dataset: Dataset,
): string[] {
  const errors: string[] = [];
  const limits = PROFILES[config.profile];
  const target = dataset.profile.columns.find(
    (column) => column.name === config.target,
  );
  const validFeatures = dataset.profile.columns
    .filter(
      (column) =>
        column.name !== config.target &&
        !config.identifiers.includes(column.name) &&
        !column.identifier,
    )
    .map((column) => column.name);
  const whole = (value: number, min: number, max: number) =>
    Number.isInteger(value) && value >= min && value <= max;
  if (!config.name.trim() || config.name.trim().length > 100)
    errors.push("Experiment name must contain 1–100 characters.");
  if (config.datasetId !== dataset.id)
    errors.push("Select an available dataset version.");
  if (
    !target ||
    target.identifier ||
    config.identifiers.includes(config.target) ||
    (config.task === "regression" && target.type !== "numerical") ||
    (config.task === "classification" &&
      target.type === "numerical" &&
      target.cardinality > 20)
  )
    errors.push(
      "Select a suitable target column for the task, excluding identifiers.",
    );
  if (!TASK_METRICS[config.task].includes(config.metric))
    errors.push("Choose an applicable primary metric.");
  if (
    !config.features.length ||
    config.features.some((feature) => !validFeatures.includes(feature)) ||
    new Set(config.features).size !== config.features.length
  )
    errors.push(
      "Select at least one unique eligible feature; exclude the target and identifiers.",
    );
  if (
    !config.candidates.length ||
    config.candidates.some(
      (candidate) => !ALGORITHMS[config.task].includes(candidate),
    ) ||
    new Set(config.candidates).size !== config.candidates.length
  )
    errors.push("Choose eligible candidate algorithms.");
  if (
    ![config.train, config.validation, config.test].every((value) =>
      whole(value, 1, 98),
    ) ||
    config.train + config.validation + config.test !== 100
  )
    errors.push(
      "Train, validation and test percentages must be positive integers totaling 100.",
    );
  if (!whole(config.seed, 0, 4_294_967_295) || !whole(config.folds, 2, 10))
    errors.push("Use an integer random seed and 2–10 cross-validation folds.");
  if (config.task === "regression" && config.imbalance !== "none")
    errors.push("Class imbalance policies apply to classification only.");
  if (
    dataset.sizeBytes > limits.mb * 1_000_000 ||
    dataset.profile.rows > limits.rows ||
    config.features.length > limits.features
  )
    errors.push("Dataset dimensions exceed the selected provisional profile.");
  if (
    !whole(config.maxCandidates, 1, limits.candidates) ||
    config.candidates.length > config.maxCandidates
  )
    errors.push(
      `Select at most ${limits.candidates} models within the configured candidate cap.`,
    );
  if (!whole(config.seconds, 1, limits.seconds))
    errors.push(`Training budget must be 1–${limits.seconds} seconds.`);
  if (config.tuning && !whole(config.trials, 1, limits.trials))
    errors.push(`Optimisation requires 1–${limits.trials} trials.`);
  return errors;
}

export function sortCandidates(
  candidates: readonly CandidateResult[],
  metric: Metric | "duration" | "latency" | "size",
  descending: boolean,
): CandidateResult[] {
  const value = (row: CandidateResult) =>
    metric === "duration"
      ? row.durationSeconds
      : metric === "latency"
        ? row.latencyMs
        : metric === "size"
          ? row.artifactMb
          : row.validation[metric];
  return [...candidates].sort((a, b) => {
    if (a.status !== b.status) return a.status === "failed" ? 1 : -1;
    const first = value(a);
    const second = value(b);
    if (first == null || second == null)
      return first == null ? (second == null ? 0 : 1) : -1;
    return (first - second) * (descending ? -1 : 1);
  });
}

export function validatePrediction(
  input: unknown,
  schema: readonly InputField[],
): string[] {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    !("records" in input)
  )
    return ["Provide a JSON object with a records array."];
  const records = (input as PredictionRequest).records;
  if (!Array.isArray(records) || records.length !== 1)
    return ["The preview accepts exactly one record."];
  const record = records[0];
  if (!record || typeof record !== "object" || Array.isArray(record))
    return ["Each record must be an object."];
  const errors: string[] = [];
  for (const field of schema) {
    const v = record[field.name];
    if (v == null || v === "") {
      if (field.required) errors.push(`${field.name} is required.`);
      continue;
    }
    if (
      field.type === "numerical" &&
      (typeof v !== "number" ||
        !Number.isFinite(v) ||
        (field.min != null && v < field.min) ||
        (field.max != null && v > field.max))
    )
      errors.push(`${field.name} must be a number within the schema range.`);
    if (
      field.type === "categorical" &&
      (typeof v !== "string" || !field.categories?.includes(v))
    )
      errors.push(`${field.name} must be an allowed category.`);
  }
  for (const key of Object.keys(record))
    if (!schema.some((field) => field.name === key))
      errors.push(`Unexpected feature: ${key}.`);
  return errors;
}

export function canDecideApproval(
  status: "pending" | "approved" | "rejected" | "expired",
): boolean {
  return status === "pending";
}

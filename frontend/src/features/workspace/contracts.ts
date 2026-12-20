// Presentation contracts for Phase 1. Backend request/response adapters will be added
// with the corresponding project-scoped API. Demo records never enter the live client.
export type Task = "classification" | "regression";
export type StatisticKind = "exact" | "approximate" | "sampled";
export type CellValue = string | number | null;
export type ColumnType = "numerical" | "categorical";
export type Metric =
  | "accuracy"
  | "precision"
  | "recall"
  | "f1"
  | "rocAuc"
  | "prAuc"
  | "mae"
  | "rmse"
  | "r2"
  | "mape";
export type ResourceProfile = "lightweight" | "standard" | "large";
export type JobStatus =
  | "queued"
  | "running"
  | "cancelling"
  | "cancelled"
  | "completed"
  | "failed"
  | "timed_out";

export interface Project {
  id: string;
  name: string;
  description: string;
  task: Task;
  createdAt: string;
  updatedAt: string;
}

export interface DatasetColumn {
  name: string;
  type: ColumnType;
  missing: number;
  cardinality: number;
  cardinalityKind: StatisticKind;
  identifier?: boolean;
  summary?: {
    min: number;
    max: number;
    mean: number;
    median: number;
    std: number;
    kind: StatisticKind;
  };
  categories?: readonly string[];
  distribution?: readonly ChartPoint[];
}

export interface ChartPoint {
  label: string;
  value: number;
}
export interface XYPoint {
  x: number;
  y: number;
  label?: string;
}
export interface DatasetProfile {
  rows: number;
  columns: readonly DatasetColumn[];
  missingCells: number;
  duplicates: { count: number; kind: StatisticKind };
  targetDistribution: readonly ChartPoint[];
  distributionKind: StatisticKind;
  correlations: {
    features: readonly string[];
    values: readonly (readonly number[])[];
    kind: StatisticKind;
  };
  warnings: readonly {
    title: string;
    detail: string;
    severity: "warning" | "info";
  }[];
  resources: { memoryMb: number; encodedWidth: number; kind: "approximate" };
  preview: readonly Record<string, CellValue>[];
}

export interface Dataset {
  id: string;
  projectId: string;
  version: string;
  name: string;
  sizeBytes: number;
  createdAt: string;
  target: string;
  state: "profiled" | "pending" | "failed";
  profile: DatasetProfile;
}

export interface ExperimentConfig {
  name: string;
  datasetId: string;
  target: string;
  task: Task;
  metric: Metric;
  features: string[];
  identifiers: string[];
  candidates: string[];
  missing: "median-mode" | "constant";
  encoding: "one-hot" | "ordinal";
  scaling: "auto" | "standard" | "none";
  imbalance: "none" | "balanced";
  train: number;
  validation: number;
  test: number;
  seed: number;
  folds: number;
  tuning: boolean;
  seconds: number;
  maxCandidates: number;
  trials: number;
  profile: ResourceProfile;
}

export interface CandidateResult {
  id: string;
  algorithm: string;
  status: "completed" | "failed";
  validation: Partial<Record<Metric, number>>;
  durationSeconds: number;
  latencyMs: number | null;
  artifactMb: number | null;
  parameters: Record<string, string | number>;
  failure?: string;
}

export interface TrainingJob {
  id: string;
  experimentId: string;
  status: JobStatus;
  stage: number;
  elapsed: number;
  budget: number;
  completedTrials: number;
  candidatesCompleted: number;
  candidatesTotal: number;
  cpuPercent?: number;
  peakMemoryMb?: number;
  logs: readonly {
    time: string;
    level: "info" | "warning" | "error";
    message: string;
  }[];
  warning?: string;
  error?: string;
  retryable: boolean;
}

export interface Experiment {
  id: string;
  projectId: string;
  createdAt: string;
  config: ExperimentConfig;
  job: TrainingJob;
  candidates: readonly CandidateResult[];
  selectedCandidateId: string;
  finalTest: Partial<Record<Metric, number>>;
  trainingRows: number;
  validationRows: number;
  testRows: number;
}

export interface InputField {
  name: string;
  type: ColumnType;
  required: boolean;
  min?: number;
  max?: number;
  categories?: readonly string[];
}
export interface ModelVersion {
  id: string;
  name: string;
  version: string;
  algorithm: string;
  experimentId: string;
  datasetId: string;
  createdAt: string;
  artifactMb: number;
  status: "registered" | "archived";
  primaryMetric: Metric;
  primaryValue: number;
  schema: readonly InputField[];
  parameters: Record<string, string | number>;
}

export interface IndividualExplanation {
  id: string;
  inputs: Record<string, CellValue>;
  baseline: number;
  output: number;
  contributions: readonly { feature: string; value: number }[];
}
export type Evaluation =
  | {
      task: "classification";
      labels: readonly string[];
      confusion: readonly (readonly number[])[];
      roc: readonly XYPoint[];
      precisionRecall: readonly XYPoint[];
    }
  | {
      task: "regression";
      actualPredicted: readonly XYPoint[];
      residuals: readonly XYPoint[];
      histogram: readonly ChartPoint[];
    };
export interface ModelExplanation {
  modelId: string;
  referenceRows: number;
  importance: readonly ChartPoint[];
  shap: readonly { feature: string; values: readonly number[] }[];
  observations: readonly IndividualExplanation[];
  evaluation: Evaluation;
  note: string;
}

export interface ToolEvent {
  name: string;
  state: "completed" | "failed" | "pending";
  detail: string;
}
export interface ApprovalRequest {
  id: string;
  action: "train" | "deploy";
  subject: string;
  config: string;
  budget: string;
  impact: string;
  status: "pending" | "approved" | "rejected" | "expired";
  expiresAt: string;
}
export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  markdown: string;
  time: string;
  tools?: readonly ToolEvent[];
  approval?: ApprovalRequest;
}
export interface Conversation {
  id: string;
  title: string;
  messages: readonly AssistantMessage[];
}

export interface Deployment {
  id: string;
  name: string;
  modelId: string;
  version: string;
  state: "active" | "paused" | "failed";
  endpoint: string;
  createdAt: string;
  auth: "api-key";
}
export interface PredictionRequest {
  records: readonly Record<string, CellValue>[];
}
export interface PredictionResponse {
  prediction: CellValue;
  probability?: number;
  durationMs: number;
  modelVersion: string;
}
export interface MonitoringEvent {
  time: string;
  type: "info" | "warning" | "error";
  message: string;
}
export interface MonitoringReport {
  series: readonly {
    label: string;
    requests: number;
    errors: number;
    averageMs: number;
    p95Ms: number;
    p99Ms: number;
  }[];
  predictionDistribution: readonly ChartPoint[];
  drift: readonly {
    feature: string;
    kind: "data" | "prediction";
    score: number;
    threshold: number;
    outcome: "stable" | "shifted";
  }[];
  events: readonly MonitoringEvent[];
}
export interface DemoWorkspaceData {
  project: Project;
  datasets: readonly Dataset[];
  experiment: Experiment;
  models: readonly ModelVersion[];
  explanation: ModelExplanation;
  conversations: readonly Conversation[];
  deployments: readonly Deployment[];
  predictionInput: PredictionRequest;
  prediction: PredictionResponse;
  monitoring: MonitoringReport;
}

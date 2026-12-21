import { isJsonObject } from "@/lib/api/errors";

export interface LiveProject {
  id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
}
export interface Page<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
}
export interface LiveDataset {
  id: string;
  project_id: string;
  filename: string;
  checksum: string | null;
  version: number;
  size_bytes: number;
  processed_bytes: number;
  row_count: number | null;
  column_count: number | null;
  status: string;
  error: string | null;
  target_column: string | null;
  task: "classification" | "regression" | null;
  created_at: string;
  updated_at: string;
  columns: { name: string; type: string; conversion: string }[] | null;
  intake_metrics: Record<string, number> | null;
}
export type Point = { label: string; value: number; proportion?: number };
export interface ProfileColumn {
  name: string;
  type: string;
  conversion: string;
  missing: number;
  missing_percentage: number;
  distinct: number;
  kind: string;
  constant: boolean;
  identifier: boolean;
  categories?: Point[];
  rare_categories?: number;
  numerical?: {
    min: number | null;
    max: number | null;
    mean: number | null;
    median: number | null;
    std: number | null;
    q1: number | null;
    q3: number | null;
    histogram: Point[];
    potential_outliers: number;
    quantiles_kind: string;
    summary_kind: string;
  };
}
export interface ResourceEstimate {
  profile: string;
  raw_bytes: number;
  estimated_width: number;
  numeric_columns: number;
  categorical_columns: number;
  dense_bytes: number;
  sparse_bytes: number;
  warnings: string[];
  kind: string;
  assumptions: string;
}
export interface LiveProfile {
  id: string;
  dataset_id: string;
  schema_version: number;
  created_at: string;
  updated_at: string;
  statistics: {
    rows: number;
    column_count: number;
    raw_bytes: number;
    processed_bytes: number;
    missing_cells: number;
    duplicate_rows: number;
    counts_kind: string;
    columns: ProfileColumn[];
    type_counts: Record<string, number>;
    correlations: {
      features: string[];
      values: (number | null)[][];
      kind: string;
      width_limit: number;
    };
    warnings: { column: string | null; message: string }[];
    resource_estimates: ResourceEstimate;
    sampling: { strategy: string; rows: number; seed: number | null };
    profile_seconds: number;
    peak_rss_kib: number;
  };
}
export interface Preview {
  columns: string[];
  rows: (string | number | boolean | null)[][];
  offset: number;
  limit: number;
  total: number;
  cells_truncated: boolean;
}
export interface TargetAnalysis {
  recommended_task: "classification" | "regression" | null;
  missing: number;
  distinct: number;
  type: string;
  distribution: Point[];
  warnings: string[];
  supported: boolean;
  resource_estimates: ResourceEstimate;
}
export interface Limits {
  upload_max_bytes: number;
  dataset_max_rows: number;
  dataset_max_columns: number;
  dataset_max_field_chars: number;
  dataset_max_row_chars: number;
  user_storage_bytes: number;
  user_dataset_limit: number;
  user_project_limit: number;
}

const strings = (value: Record<string, unknown>, names: string[]) =>
  names.every((name) => typeof value[name] === "string");
const numbers = (value: Record<string, unknown>, names: string[]) =>
  names.every(
    (name) => typeof value[name] === "number" && Number.isFinite(value[name]),
  );
const nullableNumber = (value: unknown) =>
  value === null || typeof value === "number";
const nullableString = (value: unknown) =>
  value === null || typeof value === "string";
export function isProject(value: unknown): value is LiveProject {
  return (
    isJsonObject(value) &&
    strings(value, [
      "id",
      "name",
      "description",
      "status",
      "created_at",
      "updated_at",
    ])
  );
}
function pageGuard<T>(guard: (value: unknown) => value is T) {
  return (value: unknown): value is Page<T> =>
    isJsonObject(value) &&
    numbers(value, ["total", "offset", "limit"]) &&
    Array.isArray(value.items) &&
    value.items.every(guard);
}
export const isProjectPage = pageGuard(isProject);
export function isDataset(value: unknown): value is LiveDataset {
  return (
    isJsonObject(value) &&
    strings(value, [
      "id",
      "project_id",
      "filename",
      "status",
      "created_at",
      "updated_at",
    ]) &&
    numbers(value, ["version", "size_bytes", "processed_bytes"]) &&
    nullableNumber(value.row_count) &&
    nullableNumber(value.column_count) &&
    nullableString(value.error) &&
    nullableString(value.checksum) &&
    nullableString(value.target_column) &&
    (value.task === null ||
      value.task === "classification" ||
      value.task === "regression") &&
    (value.columns === null ||
      (Array.isArray(value.columns) &&
        value.columns.every(
          (c) => isJsonObject(c) && strings(c, ["name", "type", "conversion"]),
        ))) &&
    (value.intake_metrics === null || isJsonObject(value.intake_metrics))
  );
}
export const isDatasetPage = pageGuard(isDataset);
export function isProfile(value: unknown): value is LiveProfile {
  if (
    !isJsonObject(value) ||
    !strings(value, ["id", "dataset_id", "created_at", "updated_at"]) ||
    !numbers(value, ["schema_version"]) ||
    !isJsonObject(value.statistics)
  )
    return false;
  const p = value.statistics;
  return (
    numbers(p, [
      "rows",
      "column_count",
      "raw_bytes",
      "processed_bytes",
      "missing_cells",
      "duplicate_rows",
    ]) &&
    Array.isArray(p.columns) &&
    p.columns.every(
      (c) =>
        isJsonObject(c) &&
        strings(c, ["name", "type", "conversion"]) &&
        numbers(c, ["missing", "missing_percentage", "distinct"]),
    ) &&
    Array.isArray(p.warnings) &&
    isJsonObject(p.resource_estimates) &&
    isJsonObject(p.correlations) &&
    Array.isArray(p.correlations.features) &&
    Array.isArray(p.correlations.values) &&
    isJsonObject(p.type_counts) &&
    isJsonObject(p.sampling)
  );
}
export function isPreview(value: unknown): value is Preview {
  return (
    isJsonObject(value) &&
    numbers(value, ["offset", "limit", "total"]) &&
    typeof value.cells_truncated === "boolean" &&
    Array.isArray(value.columns) &&
    value.columns.every((c) => typeof c === "string") &&
    Array.isArray(value.rows) &&
    value.rows.every(Array.isArray)
  );
}
export function isTarget(value: unknown): value is TargetAnalysis {
  return (
    isJsonObject(value) &&
    numbers(value, ["missing", "distinct"]) &&
    typeof value.type === "string" &&
    typeof value.supported === "boolean" &&
    (value.recommended_task === null ||
      ["classification", "regression"].includes(
        String(value.recommended_task),
      )) &&
    Array.isArray(value.distribution) &&
    Array.isArray(value.warnings)
  );
}
export function isLimits(value: unknown): value is Limits {
  return (
    isJsonObject(value) &&
    numbers(value, [
      "upload_max_bytes",
      "dataset_max_rows",
      "dataset_max_columns",
      "dataset_max_field_chars",
      "dataset_max_row_chars",
      "user_storage_bytes",
      "user_dataset_limit",
      "user_project_limit",
    ])
  );
}
export function isDeleted(value: unknown): value is { deleted: true } {
  return isJsonObject(value) && value.deleted === true;
}
export const pathProject = (id: string) =>
  `/api/v1/projects/${encodeURIComponent(id)}` as const;
export const pathDataset = (project: string, dataset: string) =>
  `${pathProject(project)}/datasets/${encodeURIComponent(dataset)}` as const;

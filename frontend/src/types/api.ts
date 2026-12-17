/**
 * Shared TypeScript contracts aligned with docs/API_SPECIFICATION.md (v1.1).
 * System endpoint contracts verified against the live v1 OpenAPI schema.
 */

export type ResourceProfile = "lightweight" | "standard" | "large";

export type JobLifecycleStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "timed_out";

export interface ApiErrorDetail {
  readonly code: string;
  readonly message: string;
  readonly request_id: string;
  readonly details?: readonly ValidationErrorDetail[] | null;
}

export interface ValidationErrorDetail {
  readonly source: string;
  readonly type: string;
}

export interface ApiErrorEnvelope {
  readonly error: ApiErrorDetail;
}

export interface ApiResponse<T> {
  readonly data: T;
  readonly status: number;
  readonly requestId?: string;
}

export interface ApplicationInfo {
  readonly name: string;
  readonly api_version: "v1";
  readonly documentation_url: string | null;
}

export interface HealthCheckResponse {
  readonly status: "healthy";
  readonly service: "automl-studio-api";
}

export interface ReadinessResponse {
  readonly status: "ready";
  readonly checks: Readonly<Record<string, "ready"> & {
    application: "ready";
    database: "ready";
  }>;
}

export interface SystemInfoResponse {
  readonly name: string;
  readonly version: string;
  readonly api_version: "v1";
  readonly environment: "development" | "test" | "staging" | "production";
  readonly capabilities: readonly string[];
}

export interface ProjectSummary {
  readonly id: string;
  readonly name: string;
  readonly created_at: string;
}

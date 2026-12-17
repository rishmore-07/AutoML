/**
 * Shared TypeScript contracts aligned with docs/API_SPECIFICATION.md (v1.1).
 * Runtime API integration will be implemented in Phase 0.6+.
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
}

export interface ApiErrorEnvelope {
  readonly error: ApiErrorDetail;
}

export interface HealthCheckResponse {
  readonly status: "ok" | "degraded";
  readonly service?: string;
}

export interface ProjectSummary {
  readonly id: string;
  readonly name: string;
  readonly created_at: string;
}

import type {
  ApplicationInfo,
  HealthCheckResponse,
  ReadinessResponse,
  SystemInfoResponse,
} from "../../types/api";
import { type ApiRequestOptions, requestJson } from "./client";
import { ApiError, isJsonObject } from "./errors";

type SystemRequestOptions = Pick<ApiRequestOptions, "signal" | "timeoutMs">;

export function getApplicationInfo(options?: SystemRequestOptions) {
  return requestJson(
    "/",
    (value): value is ApplicationInfo =>
      isJsonObject(value) &&
      typeof value.name === "string" &&
      value.api_version === "v1" &&
      (value.documentation_url === null || typeof value.documentation_url === "string"),
    options,
  );
}

export function getHealth(options?: SystemRequestOptions) {
  return requestJson(
    "/health",
    (value): value is HealthCheckResponse =>
      isJsonObject(value) && value.status === "healthy" && value.service === "automl-studio-api",
    options,
  );
}

export function getReadiness(options?: SystemRequestOptions) {
  return requestJson(
    "/ready",
    (value): value is ReadinessResponse =>
      isJsonObject(value) &&
      value.status === "ready" &&
      isJsonObject(value.checks) &&
      value.checks.application === "ready" &&
      value.checks.database === "ready" &&
      Object.values(value.checks).every((check) => check === "ready"),
    options,
  );
}

export function getSystemInfo(options?: SystemRequestOptions) {
  return requestJson(
    "/api/v1/system/info",
    (value): value is SystemInfoResponse =>
      isJsonObject(value) &&
      typeof value.name === "string" &&
      typeof value.version === "string" &&
      value.api_version === "v1" &&
      (value.environment === "development" ||
        value.environment === "test" ||
        value.environment === "staging" ||
        value.environment === "production") &&
      Array.isArray(value.capabilities) &&
      value.capabilities.every((capability) => typeof capability === "string"),
    options,
  );
}

export interface SystemCheck {
  readonly status: "connected" | "not-ready" | "unavailable" | "timeout" | "invalid-response";
  readonly reachable: boolean;
  readonly healthy: boolean;
  readonly readiness: "ready" | "not-ready" | "unknown";
  readonly database: "ready" | "unavailable" | "not-configured" | "unknown";
  readonly application?: ApplicationInfo;
  readonly info?: SystemInfoResponse;
  readonly error?: ApiError;
}

export async function checkSystemStatus(options?: SystemRequestOptions): Promise<SystemCheck> {
  const results = await Promise.allSettled([
    getApplicationInfo(options),
    getHealth(options),
    getReadiness(options),
    getSystemInfo(options),
  ]);
  const [application, health, readiness, info] = results;
  const failures = results.map((result) => {
    if (result.status === "rejected") {
      return result.reason instanceof ApiError ? result.reason : new ApiError("invalid-response");
    }
  });
  const readinessError = failures[2];
  const notReady = readinessError?.status === 503 && readinessError.kind === "http";
  const databaseErrorCode = notReady ? readinessError.backend?.code : undefined;
  let database: SystemCheck["database"] = "unknown";
  if (readiness.status === "fulfilled") {
    database = "ready";
  } else if (databaseErrorCode === "DATABASE_UNAVAILABLE") {
    database = "unavailable";
  } else if (databaseErrorCode === "DATABASE_NOT_CONFIGURED") {
    database = "not-configured";
  }
  const failure = failures.find((error, index) => error && !(index === 2 && notReady));
  const reachable =
    results.some((result) => result.status === "fulfilled") ||
    failures.some((error) => error?.status !== undefined);

  let status: SystemCheck["status"] = notReady ? "not-ready" : "connected";
  if (failure) {
    status = failure.kind === "timeout" || failure.kind === "invalid-response"
      ? failure.kind
      : "unavailable";
  }

  return {
    status,
    reachable,
    healthy: health.status === "fulfilled",
    readiness: readiness.status === "fulfilled" ? "ready" : notReady ? "not-ready" : "unknown",
    database,
    application: application.status === "fulfilled" ? application.value.data : undefined,
    info: info.status === "fulfilled" ? info.value.data : undefined,
    error: failure ?? readinessError,
  };
}

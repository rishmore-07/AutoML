import type { ApiErrorDetail, ValidationErrorDetail } from "../../types/api";

export type ApiErrorKind = "http" | "network" | "timeout" | "invalid-response" | "aborted";

const messages: Record<ApiErrorKind, string> = {
  http: "The API returned an error.",
  network: "Could not reach the backend. Check that the backend is running and this origin is allowed.",
  timeout: "The backend check timed out. Try refreshing.",
  "invalid-response": "The backend returned an unexpected response.",
  aborted: "The request was cancelled.",
};

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status?: number,
    readonly requestId?: string,
    readonly backend?: ApiErrorDetail,
  ) {
    super(kind === "http" && status ? `The API returned HTTP ${status}.` : messages[kind]);
    this.name = "ApiError";
  }
}

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseRequestId(value: string | null | undefined): string | undefined {
  return value && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value) ? value : undefined;
}

function isValidationDetail(value: unknown): value is ValidationErrorDetail {
  return isJsonObject(value) && typeof value.source === "string" && typeof value.type === "string";
}

export function parseApiError(value: unknown): ApiErrorDetail | undefined {
  if (!isJsonObject(value) || !isJsonObject(value.error)) {
    return undefined;
  }

  const { code, message, request_id, details } = value.error;
  if (
    typeof code !== "string" ||
    typeof message !== "string" ||
    typeof request_id !== "string" ||
    (details != null && (!Array.isArray(details) || !details.every(isValidationDetail)))
  ) {
    return undefined;
  }
  return { code, message, request_id, details };
}

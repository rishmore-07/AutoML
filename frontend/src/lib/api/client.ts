import { publicEnv } from "../../config/env";
import type { ApiResponse } from "../../types/api";
import { ApiError, parseApiError, parseRequestId } from "./errors";

const DEFAULT_TIMEOUT_MS = 5_000;

export interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
}

export async function requestJson<T>(
  path: `/${string}`,
  isResponse: (value: unknown) => value is T,
  { signal: callerSignal, timeoutMs = DEFAULT_TIMEOUT_MS, ...options }: ApiRequestOptions = {},
): Promise<ApiResponse<T>> {
  const url = new URL(path, publicEnv.apiBaseUrl);
  if (url.origin !== publicEnv.apiBaseUrl) {
    throw new ApiError("invalid-response");
  }

  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  let status: number | undefined;
  let requestId: string | undefined;

  try {
    const response = await fetch(url, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      ...options,
      headers,
      signal,
    });
    status = response.status;
    requestId = parseRequestId(response.headers.get("X-Request-ID"));

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error;
      }
    }

    if (!response.ok) {
      const envelope = parseApiError(payload);
      throw new ApiError(
        "http",
        status,
        requestId ?? parseRequestId(envelope?.request_id),
        envelope,
      );
    }
    if (!isResponse(payload)) {
      throw new ApiError("invalid-response", status, requestId);
    }
    return { data: payload, status, requestId };
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (signal.aborted) {
      const timedOut = timeout.aborted && signal.reason === timeout.reason;
      throw new ApiError(timedOut ? "timeout" : "aborted", status, requestId);
    }
    throw new ApiError("network", status, requestId);
  }
}

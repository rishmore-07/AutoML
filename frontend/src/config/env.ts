/**
 * Public frontend runtime configuration.
 * Only NEXT_PUBLIC_* variables are exposed to browser bundles.
 */
export interface PublicEnvConfig {
  readonly apiBaseUrl: string;
  readonly apiV1BaseUrl: string;
}

const DEFAULT_API_BASE_URL = "http://localhost:8000";

function normalizeBaseUrl(rawUrl: string | undefined): string {
  const candidate = rawUrl?.trim();
  if (!candidate) {
    return DEFAULT_API_BASE_URL;
  }
  return candidate.replace(/\/+$/, "");
}

const apiBaseUrl = normalizeBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL);

export const publicEnv: PublicEnvConfig = {
  apiBaseUrl,
  apiV1BaseUrl: `${apiBaseUrl}/api/v1`,
};

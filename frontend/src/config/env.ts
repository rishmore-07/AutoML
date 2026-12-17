/**
 * Public frontend configuration. Next.js embeds this value at build time.
 * Only NEXT_PUBLIC_* variables are exposed to browser bundles.
 */
export interface PublicEnvConfig {
  readonly apiBaseUrl: string;
}

const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000";

export function parseApiBaseUrl(rawUrl: string | undefined): string {
  const candidate = rawUrl?.trim() || DEFAULT_API_BASE_URL;
  try {
    const url = new URL(candidate);
    if (
      /^https?:\/\/[^/?#@\\\s]+\/?$/i.test(candidate) &&
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.pathname === "/"
    ) {
      return url.origin;
    }
  } catch {
    // Use the same safe diagnostic for malformed URLs.
  }
  throw new Error("NEXT_PUBLIC_API_BASE_URL must be an HTTP(S) origin with no credentials or path.");
}

export const publicEnv: PublicEnvConfig = {
  apiBaseUrl: parseApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL),
};

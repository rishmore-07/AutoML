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

export function validateBuildApiBaseUrl(rawUrl: string | undefined, target: string | undefined) {
  if (target === "local") return parseApiBaseUrl(rawUrl);
  if (target !== undefined && target !== "production") {
    throw new Error("STUDIO_BUILD_TARGET must be local or production.");
  }
  if (!rawUrl?.trim()) {
    throw new Error("Set NEXT_PUBLIC_API_BASE_URL for a production build.");
  }
  const { origin, protocol, hostname } = new URL(parseApiBaseUrl(rawUrl));
  const host = hostname.replace(/\.$/, "");
  if (
    protocol !== "https:" || host === "localhost" || host.endsWith(".localhost") ||
    host === "0.0.0.0" || /^127(?:\.\d+){3}$/.test(host) || host === "[::]" || host === "[::1]" ||
    /^\[::ffff:(?:7f[0-9a-f]{2}:[0-9a-f]+|0:0)\]$/.test(host)
  ) {
    throw new Error("NEXT_PUBLIC_API_BASE_URL must be a non-local HTTPS origin for production.");
  }
  return origin;
}

export const publicEnv: PublicEnvConfig = {
  apiBaseUrl: parseApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL),
};

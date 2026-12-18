import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { validateBuildApiBaseUrl } from "./src/config/env";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) {
    validateBuildApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL, process.env.STUDIO_BUILD_TARGET);
  }
  return nextConfig;
}

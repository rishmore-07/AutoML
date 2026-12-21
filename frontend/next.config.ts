import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { validateBuildApiBaseUrl } from "./src/config/env";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Full route prefetch keeps navigation content synchronized with the pathname.
  partialPrefetching: false,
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
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (supabaseUrl || publishable) {
    if (!supabaseUrl || !/^https:\/\/[^/?#@\\\s]+\/?$/.test(supabaseUrl) || !publishable || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishable)) {
      throw new Error("Configure an HTTPS Supabase origin and a publishable browser key.");
    }
  }
  if (phase === PHASE_PRODUCTION_BUILD) {
    validateBuildApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL, process.env.STUDIO_BUILD_TARGET);
    if (process.env.NEXT_PUBLIC_STUDIO_LOCAL_IDENTITY === "1" && process.env.STUDIO_BUILD_TARGET !== "local") {
      throw new Error("Local test identity cannot be enabled in deployment builds.");
    }
  }
  return nextConfig;
}

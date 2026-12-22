"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api/errors";
import { useAuth } from "./auth";

export function useResource<T>(
  path: `/${string}` | null,
  guard: (value: unknown) => value is T,
) {
  const { api, status, session } = useAuth();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const [result, setResult] = useState<{
    resourceKey: string;
    key: string;
    data?: T;
    error?: unknown;
  }>();
  const resourceKey = `${session?.user.id}:${path}`;
  const key = `${resourceKey}:${revision}`;
  useEffect(() => {
    if (!path || status !== "authenticated") return;
    const controller = new AbortController();
    void api(path, guard, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ resourceKey, key, data });
      },
      (error) => {
        const transient =
          error instanceof ApiError &&
          (error.kind === "network" ||
            error.kind === "timeout" ||
            (error.status ?? 0) >= 500);
        if (!controller.signal.aborted)
          setResult((previous) => ({
            resourceKey,
            key,
            error,
            data:
              transient && previous?.resourceKey === resourceKey
                ? previous.data
                : undefined,
          }));
      },
    );
    return () => controller.abort();
  }, [path, guard, api, status, key, resourceKey]);
  const data =
    result?.resourceKey === resourceKey && status === "authenticated"
      ? result.data
      : undefined;
  const resolved = result?.key === key && status === "authenticated";
  return {
    data,
    error: resolved ? result.error : undefined,
    loading: !!path && !resolved && data === undefined,
    refresh,
  };
}

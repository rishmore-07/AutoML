"use client";
import { useAuth } from "./auth";
import { useResource } from "./use-resource";
import { isLimits } from "./contracts";
import { Panel, Stats, formatSize } from "@/features/workspace/ui";
import { LoadError } from "./projects";
export function LiveAccountSettings() {
  const { session, mode } = useAuth();
  const limits = useResource("/api/v1/me/limits", isLimits);
  return (
    <Panel
      title="Account and intake quotas"
      description="Verified identity and active server-side ceilings."
    >
      <p className="text-sm">
        Provider: {mode} · Account{" "}
        <span className="font-mono break-all">{session?.user.id}</span>
      </p>
      {limits.loading && <p role="status">Loading quotas…</p>}
      {limits.error != null && (
        <LoadError error={limits.error} retry={limits.refresh} />
      )}
      {limits.data && (
        <Stats
          items={[
            {
              label: "Upload ceiling",
              value: formatSize(limits.data.upload_max_bytes),
            },
            {
              label: "Per-user storage",
              value: formatSize(limits.data.user_storage_bytes),
            },
            { label: "Dataset quota", value: limits.data.user_dataset_limit },
            { label: "Project quota", value: limits.data.user_project_limit },
          ]}
        />
      )}
    </Panel>
  );
}

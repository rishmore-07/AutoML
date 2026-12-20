"use client";

import { useSidebarPreference } from "@/hooks/use-sidebar-preference";

export function WorkspacePreferences() {
  const { collapsed, setCollapsed } = useSidebarPreference();
  return (
    <div className="space-y-2 text-sm">
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={collapsed}
          onChange={(event) => setCollapsed(event.target.checked)}
        />{" "}
        Start with the desktop sidebar collapsed
      </label>
      <p className="text-xs text-muted-foreground">
        Stored only as a local UI preference. Account-level preferences are
        pending.
      </p>
    </div>
  );
}

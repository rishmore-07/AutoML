import { useEffect, useState } from "react";

import { checkSystemStatus, type SystemCheck } from "../lib/api/system";

interface CompletedCheck {
  revision: number;
  check: SystemCheck;
  lastSuccessfulAt: string | null;
}

export function useSystemStatus() {
  const [revision, setRevision] = useState(0);
  const [completed, setCompleted] = useState<CompletedCheck>();
  const checking = revision !== completed?.revision;

  useEffect(() => {
    const controller = new AbortController();

    void checkSystemStatus({ signal: controller.signal }).then((check) => {
      if (controller.signal.aborted) {
        return;
      }
      const succeededAt = check.status === "connected" ? new Date().toISOString() : null;
      setCompleted((previous) => ({
        revision,
        check,
        lastSuccessfulAt: succeededAt ?? previous?.lastSuccessfulAt ?? null,
      }));
    });

    return () => controller.abort();
  }, [revision]);

  function refresh() {
    if (!checking) {
      setRevision(revision + 1);
    }
  }

  return { checking, check: completed?.check, lastSuccessfulAt: completed?.lastSuccessfulAt, refresh };
}

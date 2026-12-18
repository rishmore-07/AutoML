"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useSystemStatus } from "@/hooks/use-system-status";

export type SystemStatusState = ReturnType<typeof useSystemStatus>;

const SystemStatusContext = createContext<SystemStatusState | null>(null);

export function SystemStatusProvider({ children }: { readonly children: ReactNode }) {
  const value = useSystemStatus();
  return (
    <SystemStatusContext.Provider value={value}>
      {children}
    </SystemStatusContext.Provider>
  );
}

export function useOptionalSystemStatus(): SystemStatusState | null {
  return useContext(SystemStatusContext);
}

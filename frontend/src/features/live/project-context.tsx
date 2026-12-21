"use client";

import { createContext, useContext, type ReactNode } from "react";
import { isProject, pathProject } from "./contracts";
import { useResource } from "./use-resource";

export function useCurrentProject(pathname: string) {
  const id = /^\/projects\/([^/]+)(?:\/|$)/.exec(pathname)?.[1];
  return useResource(
    id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
      ? pathProject(id)
      : null,
    isProject,
  );
}

type Resource = ReturnType<typeof useCurrentProject>;
const Context = createContext<Resource | null>(null);
export function LiveProjectProvider({
  resource,
  children,
}: {
  resource: Resource;
  children: ReactNode;
}) {
  return <Context.Provider value={resource}>{children}</Context.Provider>;
}
export function useLiveProject() {
  const resource = useContext(Context);
  if (!resource) throw new Error("LiveProjectProvider is required.");
  return resource;
}

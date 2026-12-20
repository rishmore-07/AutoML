import { Suspense, type ReactNode } from "react";
import { WorkspaceShell } from "@/components/layout/workspace-shell";

export default function WorkspaceLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return <Suspense fallback={<main id="main-content" className="p-6 text-sm text-muted-foreground">Loading workspace…</main>}><WorkspaceShell>{children}</WorkspaceShell></Suspense>;
}

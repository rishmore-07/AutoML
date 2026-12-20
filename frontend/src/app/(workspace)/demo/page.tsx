import type { Metadata } from "next";
import { DEMO_PROJECTS } from "@/features/workspace/catalog";
import { ProjectDirectory } from "@/features/workspace/projects";

export const metadata: Metadata = {
  title: "Demo workspace",
  description: "Isolated classification and regression sample projects.",
};

export default function DemoPage() {
  return <ProjectDirectory projects={DEMO_PROJECTS} demo />;
}

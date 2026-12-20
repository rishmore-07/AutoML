import type { Metadata } from "next";
import { ProjectDirectory } from "@/features/workspace/projects";

export const metadata: Metadata = {
  title: "Projects",
  description: "AutoML Studio live project directory.",
};

export default function ProjectsPage() {
  return <ProjectDirectory projects={[]} demo={false} />;
}

import type { Metadata } from "next";
import { LiveProjectDirectory } from "@/features/live/projects";

export const metadata: Metadata = {
  title: "Projects",
  description: "AutoML Studio live project directory.",
};

export default function ProjectsPage() {
  return <LiveProjectDirectory />;
}

import type { Metadata } from "next";
import { AuthenticatedDashboard } from "@/features/live/projects";

export const metadata: Metadata = {
  title: "Workspace Overview",
  description: "AutoML Studio live workspace overview and onboarding.",
};

export default function DashboardPage() {
  return <AuthenticatedDashboard />;
}

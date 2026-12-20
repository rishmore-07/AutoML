import type { Metadata } from "next";
import { LiveDashboard } from "@/features/workspace/overview";

export const metadata: Metadata = {
  title: "Workspace Overview",
  description: "AutoML Studio live workspace overview and onboarding.",
};

export default function DashboardPage() {
  return <LiveDashboard />;
}

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { GoalsPanel } from "@/components/goals/goals-panel";

export default function GoalsPage() {
  return (
    <DashboardShell>
      <GoalsPanel />
    </DashboardShell>
  );
}

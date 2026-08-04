import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ReportsPanel } from "@/components/reports/reports-panel";

export default function ReportsPage() {
  return (
    <DashboardShell>
      <ReportsPanel />
    </DashboardShell>
  );
}

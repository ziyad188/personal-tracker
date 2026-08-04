import { InvestmentsPanel } from "@/components/investments/investments-panel";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default function InvestmentsPage() {
  return (
    <DashboardShell>
      <InvestmentsPanel />
    </DashboardShell>
  );
}

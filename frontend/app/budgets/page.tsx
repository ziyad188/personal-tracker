import { BudgetsPanel } from "@/components/budgets/budgets-panel";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default function BudgetsPage() {
  return (
    <DashboardShell>
      <BudgetsPanel />
    </DashboardShell>
  );
}

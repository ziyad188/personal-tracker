import { DashboardShell } from "@/components/layout/dashboard-shell";
import { SharedExpensesPanel } from "@/components/shared-expenses/shared-expenses-panel";

export default function SharedExpensesPage() {
  return (
    <DashboardShell>
      <SharedExpensesPanel />
    </DashboardShell>
  );
}
